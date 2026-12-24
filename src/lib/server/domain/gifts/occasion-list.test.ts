import { beforeEach, describe, expect, it } from 'bun:test';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { inEnglish } from '../../../i18n/phrase';
import { createDrizzleContactRepository } from '../../db/contact-repository';
import { createDrizzleOccasionListStore } from '../../db/occasion-list-repository';
import * as schema from '../../db/schema';
import { testDb } from '../../testing/test-db';
import { ContactGoneError } from '../contacts/require-visible';
import {
	clearOccasionEntry,
	listOccasionEntries,
	putOnOccasionList,
	takeOffOccasionList,
	UnknownOccasionError,
	type OccasionListDeps
} from './occasion-list';

// The Christmas list's hand-made entries (docs/dev/02 §2.25.18), over the real adapters so visibility is the access layer's.

const ANDY = { id: 'andy', householdId: 'h1' };
const JULIA = { id: 'julia', householdId: 'h1' };
const NOW = 1_800_000_000_000;

let db: BunSQLiteDatabase<typeof schema>;
let deps: OccasionListDeps;

beforeEach(() => {
	({ db } = testDb());
	deps = {
		occasionList: createDrizzleOccasionListStore(db),
		contacts: createDrizzleContactRepository(db),
		clock: { now: () => NOW }
	};
	db.insert(schema.household).values({ id: 'h1', name: 'H' }).run();
	db.insert(schema.user)
		.values(
			[ANDY, JULIA].map((v) => ({
				id: v.id,
				householdId: 'h1',
				email: `${v.id}@x.test`,
				name: v.id
			}))
		)
		.run();
	const person = (id: string) => ({ id, householdId: 'h1', createdBy: 'julia', displayName: id });
	db.insert(schema.contact)
		.values([
			person('anna'),
			{ ...person('old'), archivedAt: 1 },
			{ ...person('secret'), visibility: 'private' }
		])
		.run();
});

const stored = () => db.select().from(schema.giftOccasionPerson).all();
const christmas = (contactId: string) => ({ occasion: 'christmas', contactId });

describe('the Christmas list', () => {
	it('a member puts a person on the list', async () => {
		await putOnOccasionList(deps, ANDY, christmas('anna'));

		expect(await listOccasionEntries(deps, JULIA, 'christmas')).toEqual([
			{ contactId: 'anna', onList: true }
		]);
		expect(stored()[0]?.updatedAt).toBe(NOW);
	});

	it('taking off is stored as off, not as missing', async () => {
		await putOnOccasionList(deps, ANDY, christmas('anna'));

		await takeOffOccasionList(deps, ANDY, christmas('anna'));

		expect(await listOccasionEntries(deps, ANDY, 'christmas')).toEqual([
			{ contactId: 'anna', onList: false }
		]);
	});

	it('clear returns to no entry', async () => {
		await takeOffOccasionList(deps, ANDY, christmas('anna'));

		await clearOccasionEntry(deps, ANDY, christmas('anna'));

		expect(await listOccasionEntries(deps, ANDY, 'christmas')).toEqual([]);
		expect(stored()).toEqual([]);
	});

	it('an archived person is not listed', async () => {
		await putOnOccasionList(deps, ANDY, christmas('old'));
		await putOnOccasionList(deps, ANDY, christmas('anna'));

		expect(await listOccasionEntries(deps, ANDY, 'christmas')).toEqual([
			{ contactId: 'anna', onList: true }
		]);
		expect(stored()).toHaveLength(2);
	});

	it("another member's private person is neither listed nor writable", async () => {
		await putOnOccasionList(deps, JULIA, christmas('secret'));

		expect(await listOccasionEntries(deps, ANDY, 'christmas')).toEqual([]);
		expect(await listOccasionEntries(deps, JULIA, 'christmas')).toHaveLength(1);
		for (const write of [putOnOccasionList, takeOffOccasionList, clearOccasionEntry]) {
			await expect(write(deps, ANDY, christmas('secret'))).rejects.toThrow(ContactGoneError);
		}
		expect(stored().map((row) => row.onList)).toEqual([1]);
	});

	it('an unknown occasion is refused with its message', async () => {
		const input = { occasion: 'easter', contactId: 'anna' };
		const calls = [
			() => listOccasionEntries(deps, ANDY, 'easter'),
			() => putOnOccasionList(deps, ANDY, input),
			() => takeOffOccasionList(deps, ANDY, input),
			() => clearOccasionEntry(deps, ANDY, input)
		];

		for (const call of calls) {
			const error = await call().then(
				() => null,
				(thrown: unknown) => thrown
			);
			expect(error).toBeInstanceOf(UnknownOccasionError);
			expect(inEnglish((error as UnknownOccasionError).phrase)).toBe('This occasion has no list.');
		}
		expect(stored()).toEqual([]);
	});
});
