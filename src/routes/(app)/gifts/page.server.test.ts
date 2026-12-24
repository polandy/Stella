import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import { createTranslator } from '#lib/i18n/translate.js';
import type { CommandHandlers } from '#lib/server/domain/commands/dispatch.js';
import { addDays } from '#lib/dates/month.js';
import { todayFor } from '#lib/dates/today.js';
import { christmasFrom } from '#lib/gifts/idea-list.js';
import { systemClock } from '#lib/server/clock.js';
import { addGift, GiftGoneError } from '#lib/server/domain/gifts/gifts.js';
import { commandDepsWith } from '#lib/server/domain/testing/index.js';
import { createServices } from '#lib/server/services/app-services.js';
import { demoServicesWiring } from '#lib/server/testing/demo-services.js';
import {
	answerOf,
	formOf,
	MEMBER,
	routeEvent,
	type FakeServices
} from '#lib/server/testing/index.js';
import { actions, load } from './+page.server';

// The form names the person and the access layer checks it; a 404 tells a held post the idea is already gone (docs/dev/02 §2.23).

const t = createTranslator('en');

const commanding = (handlers: Partial<CommandHandlers>): FakeServices => ({
	offline: { commandDeps: commandDepsWith(handlers) }
});

const give = (services: FakeServices) =>
	answerOf(
		actions.markGiftGiven(
			routeEvent({
				services,
				params: {},
				form: formOf({
					giftId: 'g1',
					contactId: 'anna',
					givenOn: '2026-11-11',
					occasionChoice: 'birthday'
				})
			})
		)
	);

describe('markGiftGiven on the list', () => {
	it('gives the idea of the person the form names and returns to the list', async () => {
		const given: unknown[] = [];
		const services = commanding({
			'gift.markGiven': async (_actor, payload) => {
				given.push(payload);
				return { giftId: 'g1' };
			}
		});
		expect(await give(services)).toEqual({ kind: 'redirect', status: 303, location: '/gifts' });
		expect(given).toEqual([
			{ contactId: 'anna', giftId: 'g1', givenOn: '2026-11-11', occasion: 'birthday' }
		]);
	});

	it('answers 404 for an idea already gone, with the reason on its row', async () => {
		const services = commanding({
			'gift.markGiven': async () => {
				throw new GiftGoneError();
			}
		});
		expect(await give(services)).toEqual({
			kind: 'fail',
			status: 404,
			data: { giftRowError: { giftId: 'g1', message: t('errors.gift.gone') } }
		});
	});
});

describe('markGiftBought on the list', () => {
	const mark = (services: FakeServices, fields: Record<string, string>) =>
		answerOf(
			actions.markGiftBought(
				routeEvent({
					services,
					params: {},
					form: formOf({ giftId: 'g1', contactId: 'anna', ...fields })
				})
			)
		);

	it('marks the idea bought, and takes it back when the field is left out', async () => {
		const marked: unknown[] = [];
		const services = commanding({
			'gift.markBought': async (_actor, payload) => {
				marked.push(payload);
				return { giftId: 'g1' };
			}
		});
		expect(await mark(services, { bought: 'on' })).toEqual({
			kind: 'redirect',
			status: 303,
			location: '/gifts'
		});
		await mark(services, {});
		expect(marked).toEqual([
			{ contactId: 'anna', giftId: 'g1', bought: true },
			{ contactId: 'anna', giftId: 'g1', bought: false }
		]);
	});
});

/** What this test reads of the load; parsing it keeps the assertions typed. */
const byId = v.object({ id: v.string() });
const Listed = v.object({
	groups: v.array(v.object({ next: v.object({ date: v.string() }), ideas: v.array(byId) })),
	christmas: v.object({ eve: v.string(), people: v.array(v.object({ gifts: v.array(byId) })) }),
	occasions: v.array(
		v.object({
			on: v.nullable(v.string()),
			recipients: v.array(v.object({ gifts: v.array(byId) }))
		})
	)
});

describe('load of the list', () => {
	it('an idea without a day appears under the same day in both views', async () => {
		const wiring = demoServicesWiring((sqlite) => sqlite.exec('DELETE FROM gift'));
		const services = createServices(wiring);
		const member = wiring.sqlite
			.query<{ id: string; householdId: string; contactId: string }, []>(
				`SELECT u.id, u.household_id AS householdId, c.id AS contactId FROM user u
				JOIN contact c ON c.household_id = u.household_id
				WHERE c.archived_at IS NULL AND c.visibility = 'shared' LIMIT 1`
			)
			.get()!;
		const user = { ...MEMBER, id: member.id, householdId: member.householdId };
		const { giftId } = await addGift(
			services.gifts.giftDeps,
			{ userId: user.id, householdId: user.householdId },
			{
				contactId: member.contactId,
				state: 'idea',
				title: 'Kite',
				visibility: 'shared',
				note: null,
				url: null,
				givenOn: null,
				occasion: null
			}
		);

		const data = v.parse(Listed, await load(routeEvent({ services, user, url: '/gifts' })));

		const [group] = data.groups;
		expect(group?.ideas.map((idea) => idea.id)).toEqual([giftId]);
		// Christmas Eve is the card's, every other day stays in the list.
		const days: [string | null, string[][]][] = [
			...data.occasions.map((o): [string | null, string[][]] => [
				o.on,
				o.recipients.map((r) => r.gifts.map((g) => g.id))
			]),
			...(data.christmas.people.length
				? [[data.christmas.eve, [data.christmas.people.flatMap((p) => p.gifts.map((g) => g.id))]]]
				: [])
		] as [string | null, string[][]][];
		expect(days).toEqual([[group!.next.date, [[giftId]]]]);
	});
});

describe('load of the Christmas card', () => {
	const Card = v.object({
		christmas: v.object({
			people: v.array(
				v.object({ contactId: v.string(), state: v.string(), lastYear: v.nullable(v.string()) })
			),
			counts: v.object({ ready: v.number(), toBuy: v.number(), nothing: v.number() })
		})
	});

	const setup = () => {
		const wiring = demoServicesWiring((sqlite) => sqlite.exec('DELETE FROM gift'));
		const services = createServices(wiring);
		const member = wiring.sqlite
			.query<{ id: string; householdId: string }, []>(
				`SELECT u.id, u.household_id AS householdId FROM user u LIMIT 1`
			)
			.get()!;
		const people = wiring.sqlite
			.query<{ id: string }, [string]>(
				`SELECT id FROM contact WHERE household_id = ? AND archived_at IS NULL AND visibility = 'shared' LIMIT 2`
			)
			.all(member.householdId);
		const user = { ...MEMBER, id: member.id, householdId: member.householdId };
		const actor = { userId: user.id, householdId: user.householdId };
		const eve = christmasFrom(todayFor(systemClock)).date;
		const lastYear = (contactId: string) =>
			addGift(services.gifts.giftDeps, actor, {
				contactId,
				state: 'given',
				title: 'Scarf',
				visibility: 'shared',
				note: null,
				url: null,
				givenOn: addDays(eve, -30),
				occasion: 'christmas'
			});
		return { wiring, services, user, people, lastYear };
	};

	it('the load lists a person without any idea who was given a Christmas gift last year', async () => {
		const { services, user, people, lastYear } = setup();
		await lastYear(people[0]!.id);
		const { christmas } = v.parse(Card, await load(routeEvent({ services, user, url: '/gifts' })));
		expect(christmas.people).toEqual([
			{ contactId: people[0]!.id, state: 'nothing', lastYear: 'Scarf' }
		]);
		expect(christmas.counts).toEqual({ ready: 0, toBuy: 0, nothing: 1 });
	});

	it('an archived person is left out', async () => {
		const { wiring, services, user, people, lastYear } = setup();
		await lastYear(people[0]!.id);
		wiring.sqlite.query('UPDATE contact SET archived_at = 1 WHERE id = ?').run(people[0]!.id);
		const { christmas } = v.parse(Card, await load(routeEvent({ services, user, url: '/gifts' })));
		expect(christmas.people).toEqual([]);
	});
});
