import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import { createTranslator } from '#lib/i18n/translate.js';
import type { CommandHandlers } from '#lib/server/domain/commands/dispatch.js';
import { addDays } from '#lib/dates/month.js';
import { todayFor } from '#lib/dates/today.js';
import { QUICK_IDEA_TITLE_MAX } from '#lib/gifts/quick-idea.js';
import { christmasFrom } from '#lib/gifts/idea-list.js';
import { systemClock } from '#lib/server/clock.js';
import { markGiftBought } from '#lib/server/domain/gifts/bought.js';
import { addGift, GiftGoneError, listOpenIdeas } from '#lib/server/domain/gifts/gifts.js';
import { putOnOccasionList, takeOffOccasionList } from '#lib/server/domain/gifts/occasion-list.js';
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
		occasionPanel: v.string(),
		occasions: v.array(v.object({ on: v.nullable(v.string()) })),
		christmas: v.object({
			eve: v.string(),
			people: v.array(
				v.object({
					contactId: v.string(),
					firstName: v.string(),
					state: v.string(),
					byHand: v.boolean(),
					readyTitles: v.array(v.string()),
					lastYear: v.nullable(v.string())
				})
			),
			offIds: v.array(v.string()),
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
				`SELECT id FROM contact WHERE household_id = ? AND archived_at IS NULL AND visibility = 'shared' ORDER BY id LIMIT 2`
			)
			.all(member.householdId);
		const user = { ...MEMBER, id: member.id, householdId: member.householdId };
		const actor = { userId: user.id, householdId: user.householdId };
		const eve = christmasFrom(todayFor(systemClock)).date;
		const gift = {
			state: 'idea' as const,
			title: 'Scarf',
			visibility: 'shared' as const,
			note: null,
			url: null,
			givenOn: null,
			occasion: null
		};
		const given = (contactId: string, givenOn: string, title = 'Scarf') =>
			addGift(services.gifts.giftDeps, actor, {
				...gift,
				contactId,
				state: 'given',
				title,
				givenOn,
				occasion: 'christmas'
			});
		const ideaForEve = (contactId: string, title = 'Gloves') =>
			addGift(services.gifts.giftDeps, actor, {
				...gift,
				contactId,
				title,
				when: { kind: 'on_date', on: eve }
			});
		const loaded = async () =>
			v.parse(Card, await load(routeEvent({ services, user, url: '/gifts' })));
		return { wiring, services, user, actor, people, eve, given, ideaForEve, loaded };
	};

	it('nobody on the list gives no people and zero counts', async () => {
		const { eve, loaded } = setup();
		const data = await loaded();
		expect(data.christmas).toEqual({
			eve,
			people: [],
			offIds: [],
			counts: { ready: 0, toBuy: 0, nothing: 0 }
		});
		expect(data.occasions).toEqual([]);
		expect(data.occasionPanel).toBe('empty');
	});

	it('the load lists a person without any idea who was given a Christmas gift last year', async () => {
		const { people, given, eve, loaded } = setup();
		await given(people[0]!.id, addDays(eve, -365));
		const { christmas } = await loaded();
		expect(christmas.people).toMatchObject([
			{ contactId: people[0]!.id, state: 'nothing', readyTitles: [], lastYear: 'Scarf' }
		]);
		expect(christmas.counts).toEqual({ ready: 0, toBuy: 0, nothing: 1 });
	});

	it('a gift given for this Christmas makes the person ready, not last year', async () => {
		const { people, given, eve, loaded } = setup();
		await given(people[0]!.id, addDays(eve, -30));
		const { christmas } = await loaded();
		expect(christmas.people).toMatchObject([
			{ contactId: people[0]!.id, state: 'ready', readyTitles: ['Scarf'], lastYear: null }
		]);
		expect(christmas.counts).toEqual({ ready: 1, toBuy: 0, nothing: 0 });
	});

	it('a bought gift is ready and its title stands in the ready line', async () => {
		const { services, actor, people, ideaForEve, loaded } = setup();
		const { giftId } = await ideaForEve(people[0]!.id, 'Kite');
		await markGiftBought(services.gifts.giftDeps, actor, {
			contactId: people[0]!.id,
			giftId,
			bought: true
		});
		const { christmas } = await loaded();
		expect(christmas.people).toMatchObject([
			{ contactId: people[0]!.id, state: 'ready', readyTitles: ['Kite'] }
		]);
		expect(christmas.counts).toEqual({ ready: 1, toBuy: 0, nothing: 0 });
	});

	it('a person put on the list by hand is listed with nothing', async () => {
		const { services, user, people, loaded } = setup();
		await putOnOccasionList(services.gifts.occasionListDeps, user, {
			occasion: 'christmas',
			contactId: people[0]!.id
		});
		const { christmas } = await loaded();
		expect(christmas.people).toMatchObject([
			{ contactId: people[0]!.id, state: 'nothing', lastYear: null }
		]);
	});

	it('a person put on by hand is listed with byHand true and state nothing', async () => {
		const { services, user, people, given, eve, loaded } = setup();
		await putOnOccasionList(services.gifts.occasionListDeps, user, {
			occasion: 'christmas',
			contactId: people[0]!.id
		});
		await given(people[1]!.id, addDays(eve, -365));
		const { christmas } = await loaded();
		const byHand = (id: string) => christmas.people.find((p) => p.contactId === id);
		expect(byHand(people[0]!.id)).toMatchObject({ state: 'nothing', byHand: true });
		expect(byHand(people[1]!.id)).toMatchObject({ state: 'nothing', byHand: false });
	});

	it('a person taken off is named in offIds and not listed, also with a gift last year', async () => {
		const { services, user, people, given, eve, loaded } = setup();
		await given(people[0]!.id, addDays(eve, -365));
		await takeOffOccasionList(services.gifts.occasionListDeps, user, {
			occasion: 'christmas',
			contactId: people[0]!.id
		});
		const { christmas } = await loaded();
		expect(christmas.offIds).toEqual([people[0]!.id]);
		expect(christmas.people.map((p) => p.contactId)).not.toContain(people[0]!.id);
	});

	it('the people stand nothing first, then by first name', async () => {
		const { wiring, services, user, people, ideaForEve, loaded } = setup();
		wiring.sqlite.query(`UPDATE contact SET first_name = 'Zed' WHERE id = ?`).run(people[0]!.id);
		wiring.sqlite.query(`UPDATE contact SET first_name = 'Abe' WHERE id = ?`).run(people[1]!.id);
		for (const person of people)
			await putOnOccasionList(services.gifts.occasionListDeps, user, {
				occasion: 'christmas',
				contactId: person.id
			});
		expect((await loaded()).christmas.people.map((p) => p.firstName)).toEqual(['Abe', 'Zed']);

		await ideaForEve(people[1]!.id);
		expect((await loaded()).christmas.people.map((p) => p.firstName)).toEqual(['Zed', 'Abe']);
	});

	it('an archived person is left out, an unarchived one stays', async () => {
		const { wiring, people, given, eve, loaded } = setup();
		for (const person of people) await given(person.id, addDays(eve, -365));
		wiring.sqlite.query('UPDATE contact SET archived_at = 1 WHERE id = ?').run(people[0]!.id);
		const { christmas } = await loaded();
		expect(christmas.people.map((p) => p.contactId)).toEqual([people[1]!.id]);
	});

	it("another member's private person is left out, a shared one stays", async () => {
		const { wiring, people, given, eve, loaded } = setup();
		for (const person of people) await given(person.id, addDays(eve, -365));
		wiring.sqlite
			.query(
				`INSERT INTO user (id, household_id, email, name) SELECT 'other', household_id, 'other@x.test', 'Other' FROM contact WHERE id = ?`
			)
			.run(people[0]!.id);
		wiring.sqlite
			.query(`UPDATE contact SET visibility = 'private', created_by = 'other' WHERE id = ?`)
			.run(people[0]!.id);
		const { christmas } = await loaded();
		expect(christmas.people.map((p) => p.contactId)).toEqual([people[1]!.id]);
	});

	it('the Eve is the card’s, whatever day the calendar has: only Christmas ideas leave no day card', async () => {
		const { people, ideaForEve, eve, loaded } = setup();
		await ideaForEve(people[0]!.id);
		const data = await loaded();
		expect(data.occasions.map((o) => o.on)).not.toContain(eve);
		expect(data.christmas.people).toMatchObject([{ state: 'toBuy' }]);
		// The Eve counts as a day, so the page does not call the ideas undated (docs/dev/02 §2.25.18).
		expect(data.occasionPanel).toBe('days');
	});
});

describe('the Christmas card quick idea', () => {
	const setup = () => {
		const wiring = demoServicesWiring((sqlite) => sqlite.exec('DELETE FROM gift'));
		const services = createServices(wiring);
		const member = wiring.sqlite
			.query<{ id: string; householdId: string }, []>(
				`SELECT u.id, u.household_id AS householdId FROM user u LIMIT 1`
			)
			.get()!;
		const [anna] = wiring.sqlite
			.query<{ id: string }, [string]>(
				`SELECT id FROM contact WHERE household_id = ? AND archived_at IS NULL AND visibility = 'shared' ORDER BY id LIMIT 1`
			)
			.all(member.householdId);
		const user = { ...MEMBER, id: member.id, householdId: member.householdId };
		const viewer = { id: user.id, householdId: user.householdId };
		const post = (action: 'addIdea' | 'removeIdea', fields: Record<string, string>) =>
			answerOf(actions[action](routeEvent({ services, user, params: {}, form: formOf(fields) })));
		const open = () => listOpenIdeas(services.gifts.giftDeps, viewer);
		return { wiring, services, user, anna: anna!.id, post, open };
	};

	it('addIdea notes an idea for Christmas for that person', async () => {
		const { wiring, anna, post, open } = setup();
		const answer = await post('addIdea', { contactId: anna, title: '  Scarf ' });
		expect(answer).toMatchObject({ kind: 'data', data: { ideaAdded: { contactId: anna } } });
		const [idea, ...rest] = await open();
		expect(rest).toEqual([]);
		expect(idea).toMatchObject({
			contactId: anna,
			title: 'Scarf',
			when: { kind: 'on_date', on: christmasFrom(todayFor(systemClock)).date }
		});
		expect(idea!.id).toBe(
			(answer as { data: { ideaAdded: { giftId: string } } }).data.ideaAdded.giftId
		);
		expect(
			wiring.sqlite
				.query(`SELECT visibility, hidden_from_recipient AS hidden, state FROM gift WHERE id = ?`)
				.get(idea!.id)
		).toEqual({ visibility: 'shared', hidden: 0, state: 'idea' });
	});

	it('addIdea without a title answers 400 with the message', async () => {
		const { anna, post, open } = setup();
		expect(await post('addIdea', { contactId: anna, title: '   ' })).toEqual({
			kind: 'fail',
			status: 400,
			data: { ideaError: { contactId: anna, message: t('gifts.christmas.ideaMissing') } }
		});
		expect(await open()).toEqual([]);
	});

	it('addIdea with a title over the limit answers 400 with the length message, not the empty one', async () => {
		const { anna, post, open } = setup();
		const answer = await post('addIdea', {
			contactId: anna,
			title: 'a'.repeat(QUICK_IDEA_TITLE_MAX + 1)
		});
		expect(answer).toEqual({
			kind: 'fail',
			status: 400,
			data: {
				ideaError: {
					contactId: anna,
					message: t('gifts.christmas.ideaTooLong', { max: QUICK_IDEA_TITLE_MAX })
				}
			}
		});
		expect(await open()).toEqual([]);
	});

	it('addIdea for a person the member may not see is refused', async () => {
		const { wiring, anna, post, open } = setup();
		wiring.sqlite
			.query(
				`INSERT INTO user (id, household_id, email, name) SELECT 'other', household_id, 'other@x.test', 'Other' FROM contact WHERE id = ?`
			)
			.run(anna);
		wiring.sqlite
			.query(`UPDATE contact SET visibility = 'private', created_by = 'other' WHERE id = ?`)
			.run(anna);
		const answer = await post('addIdea', { contactId: anna, title: 'Scarf' });
		expect(answer).toEqual({
			kind: 'fail',
			status: 400,
			data: { giftError: t('errors.contact.notFound') }
		});
		expect(await open()).toEqual([]);
	});

	it('removeIdea removes the idea it is given and nothing else', async () => {
		const { anna, post, open } = setup();
		const added = async (title: string) =>
			(
				(await post('addIdea', { contactId: anna, title })) as {
					data: { ideaAdded: { giftId: string } };
				}
			).data.ideaAdded.giftId;
		const scarf = await added('Scarf');
		const kite = await added('Kite');
		expect(await post('removeIdea', { contactId: anna, giftId: scarf })).toEqual({
			kind: 'redirect',
			status: 303,
			location: '/gifts'
		});
		expect((await open()).map((idea) => idea.id)).toEqual([kite]);
	});
});

describe('whose hands a gift is in on the list and the Christmas card (D17)', () => {
	const Hands = v.object({
		groups: v.array(
			v.object({ ideas: v.array(v.object({ title: v.string(), ours: v.boolean() })) })
		),
		christmas: v.object({
			people: v.array(
				v.object({ gifts: v.array(v.object({ title: v.string(), ours: v.boolean() })) })
			)
		})
	});

	/** A member whose own person has a child, a giver outside the household, and a recipient. */
	const setup = () => {
		const wiring = demoServicesWiring((sqlite) => sqlite.exec('DELETE FROM gift'));
		const services = createServices(wiring);
		const member = wiring.sqlite
			.query<{ id: string; householdId: string }, []>(
				`SELECT u.id, u.household_id AS householdId FROM user u LIMIT 1`
			)
			.get()!;
		const [parent, child, outsider, recipient] = wiring.sqlite
			.query<{ id: string }, [string]>(
				`SELECT id FROM contact WHERE household_id = ? AND archived_at IS NULL AND visibility = 'shared'
				AND id NOT IN (SELECT self_contact_id FROM user WHERE self_contact_id IS NOT NULL)
				ORDER BY id LIMIT 4`
			)
			.all(member.householdId)
			.map((row) => row.id);
		wiring.sqlite.query(`UPDATE user SET self_contact_id = ? WHERE id = ?`).run(parent!, member.id);
		wiring.sqlite
			.query(
				`INSERT INTO relationship (id, household_id, from_contact_id, to_contact_id, type_id, parent_kind, created_by)
				VALUES ('rel-ours', ?, ?, ?, 'parent_child', 'biological', ?)`
			)
			.run(member.householdId, parent!, child!, member.id);
		const user = { ...MEMBER, id: member.id, householdId: member.householdId };
		const eve = christmasFrom(todayFor(systemClock)).date;
		const note = (title: string, giver: { contactId: string } | null) =>
			addGift(
				services.gifts.giftDeps,
				{ userId: user.id, householdId: user.householdId },
				{
					contactId: recipient!,
					state: 'idea',
					title,
					visibility: 'shared',
					note: null,
					url: null,
					givenOn: null,
					occasion: null,
					when: { kind: 'on_date', on: eve },
					giver
				}
			);
		const loaded = async () =>
			v.parse(Hands, await load(routeEvent({ services, user, url: '/gifts' })));
		return { parent: parent!, child: child!, outsider: outsider!, note, loaded };
	};

	const oursOf = (rows: { title: string; ours: boolean }[]) =>
		Object.fromEntries(rows.map((row) => [row.title, row.ours]));

	it('nobody named, a member’s own person and their child are ours; another giver is not', async () => {
		const { parent, child, outsider, note, loaded } = setup();
		await note('Nobody', null);
		await note('Parent', { contactId: parent });
		await note('Child', { contactId: child });
		await note('Outsider', { contactId: outsider });
		const data = await loaded();
		const expected = { Nobody: true, Parent: true, Child: true, Outsider: false };
		expect(oursOf(data.groups.flatMap((group) => group.ideas))).toEqual(expected);
		expect(oursOf(data.christmas.people.flatMap((person) => person.gifts))).toEqual(expected);
	});
});
