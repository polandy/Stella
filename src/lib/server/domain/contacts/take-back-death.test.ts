import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { inEnglish } from '../../../i18n/phrase';
import { createTranslator } from '../../../i18n/translate';
import * as schema from '../../db/schema';
import { seedRelationshipTypes } from '../../db/seed';
import { createServices } from '../../services/app-services';
import { applyChangeSet, undoChangeSet } from '../change-sets/change-sets';
import { changeSetDb, commandWith } from '../testing/change-set-db';
import { TakeBackRefusedError } from './take-back-death';

// Taking a death back over real stores (docs/dev/02 §2.13.6): Lea has died, Anna is the survivor.

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
const REFUSAL =
	'Anna is with Jonas by now, and that partnership still holds. Set one of the two to former first.';

let world: ReturnType<typeof changeSetDb>;

beforeEach(() => {
	world = changeSetDb(createServices);
	seedRelationshipTypes(world.db);
	person('anna', 'Anna');
	person('jonas', 'Jonas');
});

function person(id: string, displayName: string, owner?: string) {
	world.db
		.insert(schema.contact)
		.values({
			id,
			householdId: 'h1',
			createdBy: owner ?? 'u1',
			displayName,
			...(owner && { visibility: 'private' as const })
		})
		.run();
}

function tie(
	from: string,
	to: string,
	extra: { status?: string; untilDate?: string; key?: string } = {}
) {
	const { key = 'spouse', ...columns } = extra;
	const type = world.db
		.select()
		.from(schema.relationshipType)
		.all()
		.find((one) => one.key === key);
	if (!type) throw new Error(`No type ${key}`);
	world.db
		.insert(schema.relationship)
		.values({
			id: `${from}-${to}`,
			householdId: 'h1',
			createdBy: 'u1',
			fromContactId: from,
			toContactId: to,
			typeId: type.id,
			...columns
		})
		.run();
}

const lea = () =>
	world.db.select().from(schema.contact).where(eq(schema.contact.id, 'lea')).get();

const setDeath = (deceased: boolean, day: string | null = null) =>
	world.deps.handlers['contact.setDeath'](actor, { contactId: 'lea', deceased, day });

/** Lea and Anna married, Lea dead on the day given. */
async function widow(day: string | null = '2026-12-01') {
	tie('anna', 'lea');
	await setDeath(true, day);
}

describe('taking a death back', () => {
	it('is refused while the survivor has a new partnership, naming both', async () => {
		await widow();
		tie('anna', 'jonas', { key: 'partner' });
		const refused = await setDeath(false).catch((error: unknown) => error);
		expect(refused).toBeInstanceOf(TakeBackRefusedError);
		const { phrase } = refused as TakeBackRefusedError;
		expect(inEnglish(phrase)).toBe(REFUSAL);
		expect(phrase(createTranslator('de'))).toBe(
			'Anna ist inzwischen mit Jonas zusammen, und diese Partnerschaft besteht noch. Setze zuerst eine der beiden auf ehemalig.'
		);
		expect(lea()).toMatchObject({ isDeceased: true, deathDate: '2026-12-01' });
	});

	it.each([
		['the new partnership is former', () => tie('anna', 'jonas', { status: 'former' })],
		[
			'the new partner has died too',
			() => {
				tie('anna', 'jonas');
				world.db
					.update(schema.contact)
					.set({ isDeceased: true })
					.where(eq(schema.contact.id, 'jonas'))
					.run();
			}
		],
		['there is no new partnership', () => {}]
	])('is taken where %s', async (_when, arrange) => {
		await widow();
		arrange();
		await setDeath(false);
		expect(lea()).toMatchObject({ isDeceased: false, deathDate: null });
	});

	it('is taken where the actor cannot see the new partner', async () => {
		await widow();
		person('otto', 'Otto', 'u2');
		tie('anna', 'otto');
		await setDeath(false);
		expect(lea()?.isDeceased).toBe(false);
	});

	it('is taken where the tie ended on the death day, which reads former again', async () => {
		tie('anna', 'lea', { status: 'former', untilDate: '2026-12-01' });
		await setDeath(true, '2026-12-01');
		tie('anna', 'jonas');
		await setDeath(false);
		expect(lea()?.isDeceased).toBe(false);
	});

	it('leaves the day of death free to change', async () => {
		await widow();
		tie('anna', 'jonas');
		await setDeath(true, '2026-11-30');
		expect(lea()?.deathDate).toBe('2026-11-30');
	});

	it('refuses nobody who is not recorded as dead', async () => {
		tie('anna', 'lea');
		tie('anna', 'jonas');
		await setDeath(false);
		expect(lea()?.isDeceased).toBe(false);
	});

	it('is refused the same way when a change set is undone, and nothing is undone', async () => {
		tie('anna', 'lea');
		const command = commandWith('contact.setDeath', {
			contactId: 'lea',
			deceased: true,
			day: '2026-12-01'
		});
		const items = [{ command, expect: null }];
		const applied = await applyChangeSet(world.deps, actor, { id: 'set-1', items });
		expect(applied.status).toBe('applied');
		tie('anna', 'jonas');

		const outcome = await undoChangeSet(world.deps, actor, { id: 'set-1' });
		if (outcome.status !== 'refused') throw new Error('The undo was taken');
		expect(inEnglish(outcome.reason)).toBe(REFUSAL);
		expect(lea()).toMatchObject({ isDeceased: true, deathDate: '2026-12-01' });

		// Once one of the two is former, the same set is still there to undo.
		world.db
			.update(schema.relationship)
			.set({ status: 'former' })
			.where(eq(schema.relationship.id, 'anna-jonas'))
			.run();
		expect(await undoChangeSet(world.deps, actor, { id: 'set-1' })).toEqual({
			status: 'undone',
			kept: []
		});
		expect(lea()?.isDeceased).toBe(false);
	});
});
