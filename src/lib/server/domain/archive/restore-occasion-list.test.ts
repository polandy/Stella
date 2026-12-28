import { describe, expect, it } from 'bun:test';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import type { HouseholdSnapshot } from './archive';
import { buildArchiveDocument } from './document';
import { planRestore, type RestoreTarget } from './restore';
import type { RestoreWarning } from './restore-context';

// The hand-made Christmas list through an archive and back (docs/dev/02 §2.15, §2.25.18).

const clock: Clock = { now: () => Date.UTC(2026, 11, 20, 8, 0) };
const UPDATED = Date.UTC(2026, 10, 1);

function counter(): IdGenerator {
	let n = 0;
	return { next: () => `new-${++n}` };
}

const target: RestoreTarget = {
	householdId: 'h-here',
	actorId: 'u-admin',
	memberIds: ['u-admin'],
	relationshipTypeIds: [],
	symmetricTypeIds: [],
	tags: [],
	birthdays: new Map(),
	locale: 'en'
};

const entry = (contact_id: string, on_list = 1, occasion = 'christmas') => ({
	household_id: 'h-old',
	occasion,
	contact_id,
	on_list,
	updated_at: UPDATED
});

const snapshotWith = (entries: Record<string, unknown>[]) =>
	({
		householdName: 'Familie Brunner',
		mediaPaths: [],
		tables: {
			contact: ['mia', 'ben'].map((id) => ({ id, display_name: id, created_by: 'u-1' })),
			gift_occasion_person: entries
		}
	}) satisfies HouseholdSnapshot;

const documentOf = (entries: Record<string, unknown>[]) =>
	JSON.parse(JSON.stringify(buildArchiveDocument(snapshotWith(entries), clock.now())));

const restore = (document: unknown) => planRestore({ ids: counter(), clock }, document, target);

const entriesOf = (plan: ReturnType<typeof planRestore>) =>
	plan.tables.find((t) => t.table === 'gift_occasion_person')?.rows;

const restored = (contact_id: string, on_list = 1) => ({
	household_id: 'h-here',
	occasion: 'christmas',
	contact_id,
	on_list,
	updated_at: UPDATED
});

const skipped = (count: number): RestoreWarning[] => [
	{ code: 'rowsWithoutParent', table: 'gift_occasion_person', count }
];

describe('the Christmas list in an archive', () => {
	it('an entry is exported and restored', () => {
		const document = documentOf([entry('mia')]);
		expect(document.occasionPeople).toEqual([
			{ occasion: 'christmas', contactId: 'mia', onList: true, updatedAt: UPDATED }
		]);
		const plan = restore(document);
		expect(entriesOf(plan)).toEqual([restored('mia')]);
		const order = plan.tables.map((t) => t.table);
		expect(order.indexOf('contact')).toBeLessThan(order.indexOf('gift_occasion_person'));
		expect(plan.warnings).toEqual([]);
	});

	it('an export without the list restores no entries and does not fail', () => {
		const document = documentOf([]);
		delete document.occasionPeople;
		const plan = restore(document);
		expect(entriesOf(plan)).toEqual([]);
		expect(plan.warnings).toEqual([]);
	});

	it('an entry whose person is not in the archive is skipped and counted', () => {
		const plan = restore(documentOf([entry('mia'), entry('gone'), entry('gone-too', 0)]));
		expect(entriesOf(plan)).toEqual([restored('mia')]);
		expect(plan.warnings).toEqual(skipped(2));
	});

	it('an entry with an unknown occasion is skipped', () => {
		const plan = restore(documentOf([entry('mia', 1, 'easter'), entry('ben')]));
		expect(entriesOf(plan)).toEqual([restored('ben')]);
		expect(plan.warnings).toEqual(skipped(1));
	});

	it('an entry that does not say whether the person is on the list is skipped', () => {
		const document = documentOf([entry('mia')]);
		delete document.occasionPeople[0].onList;
		const plan = restore(document);
		expect(entriesOf(plan)).toEqual([]);
		expect(plan.warnings).toEqual(skipped(1));
	});

	it('an entry without a time of its own is stamped with the import', () => {
		const document = documentOf([entry('mia')]);
		delete document.occasionPeople[0].updatedAt;
		expect(entriesOf(restore(document))).toEqual([{ ...restored('mia'), updated_at: clock.now() }]);
	});

	it('a taken-off entry stays taken off after the round trip', () => {
		const plan = restore(documentOf([entry('ben', 0)]));
		expect(entriesOf(plan)).toEqual([restored('ben', 0)]);
	});
});
