import { beforeAll, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import * as schema from '../db/schema';
import { contact, note } from '../db/schema';
import {
	childRecordBrowsableBy,
	contactBrowsableBy,
	contactTakeBackBy,
	contactVisibleTo
} from './query-scoping';
import type { Viewer } from './visibility';
import { testDb } from '../testing/test-db';

// The conditions with no twin in `visibility.ts`, `contactBrowsableBy`, `childRecordBrowsableBy` and `contactTakeBackBy` (docs/dev/04 §4.9); the rest are held by `visibility-parity.test.ts`.

const H1 = 'household-1';
const U1 = 'user-1-owner';
const U2 = 'user-2-member';

const viewerU1: Viewer = { id: U1, householdId: H1 };
const viewerU2: Viewer = { id: U2, householdId: H1 };

let db: BunSQLiteDatabase<typeof schema>;

beforeAll(() => {
	const { db: freshDb } = testDb();
	db = freshDb;

	db.insert(schema.household).values({ id: H1, name: 'Household One' }).run();
	db.insert(schema.user)
		.values([
			{ id: U1, householdId: H1, email: 'u1@example.test', name: 'Owner' },
			{ id: U2, householdId: H1, email: 'u2@example.test', name: 'Member' }
		])
		.run();
	db.insert(contact)
		.values([
			{
				id: 'c-shared',
				householdId: H1,
				createdBy: U1,
				visibility: 'shared',
				displayName: 'Shared'
			},
			{ id: 'c-priv-u1', householdId: H1, createdBy: U1, visibility: 'private', displayName: 'U1' },
			{ id: 'c-priv-u2', householdId: H1, createdBy: U2, visibility: 'private', displayName: 'U2' }
		])
		.run();
	db.insert(note)
		.values([
			{ id: 'n-shared', contactId: 'c-shared', createdBy: U1, visibility: 'shared', body: 'a' },
			{ id: 'n-priv-u1', contactId: 'c-shared', createdBy: U1, visibility: 'private', body: 'b' }
		])
		.run();
});

// Built once per file, so a case that archives puts it back.
const setArchived = (id: string, at: number | null) =>
	db.update(contact).set({ archivedAt: at }).where(eq(contact.id, id)).run();

function scopedContactIds(viewer: Viewer): string[] {
	return db
		.select({ id: contact.id })
		.from(contact)
		.where(contactVisibleTo(viewer))
		.all()
		.map((r) => r.id)
		.sort();
}

describe('contactBrowsableBy (visible and not archived)', () => {
	function browsableContactIds(viewer: Viewer): string[] {
		return db
			.select({ id: contact.id })
			.from(contact)
			.where(contactBrowsableBy(viewer))
			.all()
			.map((r) => r.id)
			.sort();
	}

	it('drops an archived contact that is otherwise perfectly visible', () => {
		setArchived('c-shared', 1_700_000_000_000);
		try {
			expect(browsableContactIds(viewerU1)).toEqual(['c-priv-u1']);
			// Visibility still says yes, which is why the graph and kinship keep reading `contactVisibleTo` alone.
			expect(scopedContactIds(viewerU1)).toEqual(['c-priv-u1', 'c-shared']);
		} finally {
			setArchived('c-shared', null);
		}
	});

	it('is exactly visibility while nothing is archived', () => {
		expect(browsableContactIds(viewerU1)).toEqual(scopedContactIds(viewerU1));
		expect(browsableContactIds(viewerU2)).toEqual(scopedContactIds(viewerU2));
	});
});

describe('childRecordBrowsableBy (visible, and its person not archived)', () => {
	function browsableNoteIds(viewer: Viewer): string[] {
		return db
			.select({ id: note.id })
			.from(note)
			.innerJoin(contact, eq(note.contactId, contact.id))
			.where(childRecordBrowsableBy(viewer, note))
			.all()
			.map((r) => r.id)
			.sort();
	}

	it('keeps the visibility rule: a private note only for its author', () => {
		expect(browsableNoteIds(viewerU1)).toEqual(['n-priv-u1', 'n-shared']);
		expect(browsableNoteIds(viewerU2)).toEqual(['n-shared']);
	});

	it('drops every note of an archived person', () => {
		setArchived('c-shared', 1_700_000_000_000);
		try {
			expect(browsableNoteIds(viewerU1)).toEqual([]);
			expect(browsableNoteIds(viewerU2)).toEqual([]);
		} finally {
			setArchived('c-shared', null);
		}
	});
});

describe('contactTakeBackBy (only whoever added them, and still sees them)', () => {
	const takeable = (viewer: Viewer) =>
		db
			.select({ id: contact.id })
			.from(contact)
			.where(contactTakeBackBy(viewer))
			.all()
			.map((r) => r.id)
			.sort();

	it('leaves another member’s shared person alone', () => {
		expect(takeable(viewerU1)).toEqual(['c-priv-u1', 'c-shared']);
		expect(takeable(viewerU2)).toEqual(['c-priv-u2']);
	});

	it('takes no person of another household, even one the viewer added', () => {
		expect(takeable({ id: U1, householdId: 'household-2' })).toEqual([]);
	});
});
