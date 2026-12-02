import { beforeAll, describe, expect, it } from 'bun:test';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type * as schema from '../db/schema';
import { user } from '../db/schema';
import { memberRemovableBy, memberRestorableBy } from './query-scoping';
import { H1, REMOVERS, seedParityDb, U1, U2, U3, U4 } from './visibility-parity.fixture';
import { canRemoveMember, canRestoreMember, type Remover } from './visibility';

// An admin removes any other current member of their household and restores any former one (docs/dev/02 §2.1), held both ways to the parity fixture plus one removed member.

const GONE = 'user-5-removed';

let db: BunSQLiteDatabase<typeof schema>;

beforeAll(() => {
	db = seedParityDb();
	db.insert(user)
		.values({ id: GONE, householdId: H1, email: 'gone@example.test', name: GONE, removedAt: 1 })
		.run();
});

const ts = (remover: Remover) =>
	db
		.select()
		.from(user)
		.all()
		.filter((m) =>
			canRemoveMember(remover, {
				id: m.id,
				householdId: m.householdId,
				removed: m.removedAt !== null
			})
		)
		.map((m) => m.id)
		.sort();

const sql = (remover: Remover) =>
	db
		.select({ id: user.id })
		.from(user)
		.where(memberRemovableBy(remover))
		.all()
		.map((m) => m.id)
		.sort();

describe('canRemoveMember and memberRemovableBy pick the same rows', () => {
	for (const [name, remover] of Object.entries(REMOVERS)) {
		it(`remover ${name}`, () => {
			expect(sql(remover)).toEqual(ts(remover));
		});
	}
});

describe('each refused removal has an allowed control', () => {
	it('an admin removes the other member of their household', () => {
		for (const side of [ts(REMOVERS.u1Admin), sql(REMOVERS.u1Admin)]) {
			expect(side).toEqual([U2]);
		}
	});

	it('an admin never removes themselves, someone already removed, or another household', () => {
		for (const side of [ts(REMOVERS.u1Admin), sql(REMOVERS.u1Admin)]) {
			expect(side).not.toContain(U1);
			expect(side).not.toContain(GONE);
			expect(side).not.toContain(U4);
		}
		// The control: household 2's admin may remove its own member.
		expect(ts(REMOVERS.u3Admin)).toEqual([U4]);
	});

	it('a member removes nobody', () => {
		for (const side of [ts(REMOVERS.u2), sql(REMOVERS.u2)]) expect(side).toEqual([]);
		expect(ts(REMOVERS.u3Admin)).not.toContain(U3);
	});
});

const restoreTs = (remover: Remover) =>
	db
		.select()
		.from(user)
		.all()
		.filter((m) =>
			canRestoreMember(remover, {
				id: m.id,
				householdId: m.householdId,
				removed: m.removedAt !== null
			})
		)
		.map((m) => m.id)
		.sort();

const restoreSql = (remover: Remover) =>
	db
		.select({ id: user.id })
		.from(user)
		.where(memberRestorableBy(remover))
		.all()
		.map((m) => m.id)
		.sort();

describe('canRestoreMember and memberRestorableBy pick the same rows', () => {
	for (const [name, remover] of Object.entries(REMOVERS)) {
		it(`restorer ${name}`, () => {
			expect(restoreSql(remover)).toEqual(restoreTs(remover));
		});
	}
});

describe('each refused restore has an allowed control', () => {
	it('an admin restores the former member of their household, and no current one', () => {
		for (const side of [restoreTs(REMOVERS.u1Admin), restoreSql(REMOVERS.u1Admin)]) {
			expect(side).toEqual([GONE]);
		}
	});

	it('a member restores nobody, and another household’s admin restores nobody of household 1', () => {
		for (const side of [restoreTs(REMOVERS.u2), restoreSql(REMOVERS.u2)]) expect(side).toEqual([]);
		for (const side of [restoreTs(REMOVERS.u3Admin), restoreSql(REMOVERS.u3Admin)]) {
			expect(side).not.toContain(GONE);
		}
	});
});
