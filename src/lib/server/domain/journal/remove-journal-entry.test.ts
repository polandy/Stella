import { unexpectedLog } from '../testing';
import { beforeEach, describe, expect, it } from 'bun:test';
import { createDrizzleJournalRepository } from '../../db/journal-repository';
import * as schema from '../../db/schema';
import { fixedClock, sequentialIds } from '../testing';
import {
	admin,
	ADMIN,
	author,
	AUTHOR,
	foreignAdmin,
	H,
	member,
	MEMBER,
	removalDb,
	type RemovalDb
} from '../testing/removal-db';
import { entryDigest, removeJournalEntry, removeUntouchedEntry, type Written } from './journal';

// Wired to the real adapter, because the photos, mentions and the activity entry in the same transaction live there.

const NOW = 1_760_000_000_000;

let t: RemovalDb;
let files: string[];
let deps: Parameters<typeof removeJournalEntry>[0];

function addEntry(id: string, over: Partial<typeof schema.journalEntry.$inferInsert> = {}) {
	t.db
		.insert(schema.journalEntry)
		.values({
			id,
			contactId: 'c-kurt',
			subjectKey: 'c-kurt',
			createdBy: AUTHOR,
			visibility: 'shared',
			entryDate: '2026-10-08',
			body: id,
			...over
		})
		.run();
}

const entryIds = () =>
	t.db
		.select({ id: schema.journalEntry.id })
		.from(schema.journalEntry)
		.all()
		.map((r) => r.id);
const activity = () => t.db.select().from(schema.activityLog).all();

beforeEach(() => {
	t = removalDb();
	files = [];
	deps = {
		log: unexpectedLog,
		journal: createDrizzleJournalRepository(t.db, sequentialIds('tag')),
		media: { delete: async (path) => void files.push(path) },
		ids: sequentialIds('activity'),
		clock: fixedClock(NOW)
	};
});

describe('removeJournalEntry: who may', () => {
	it('lets the author remove their own entry, shared or private, and logs nothing', async () => {
		addEntry('j-shared');
		addEntry('j-private', { visibility: 'private', entryDate: '2026-10-07' });

		expect(await removeJournalEntry(deps, author, 'j-shared')).toBe(true);
		expect(await removeJournalEntry(deps, author, 'j-private')).toBe(true);

		expect(entryIds()).toEqual([]);
		expect(activity()).toEqual([]);
	});

	it("lets an admin remove another member's shared entry", async () => {
		addEntry('j-shared');
		expect(await removeJournalEntry(deps, admin, 'j-shared')).toBe(true);
		expect(entryIds()).toEqual([]);
	});

	it("refuses an admin on another member's private entry, and keeps it", async () => {
		addEntry('j-private', { visibility: 'private' });
		addEntry('j-control', { entryDate: '2026-10-07' });

		expect(await removeJournalEntry(deps, admin, 'j-private')).toBe(false);
		expect(await removeJournalEntry(deps, admin, 'j-control')).toBe(true);
		expect(entryIds()).toEqual(['j-private']);
	});

	it("refuses a member on someone else's shared entry", async () => {
		addEntry('j-ninas');
		addEntry('j-mias', { createdBy: MEMBER });

		expect(await removeJournalEntry(deps, member, 'j-ninas')).toBe(false);
		expect(await removeJournalEntry(deps, member, 'j-mias')).toBe(true);
		expect(entryIds()).toEqual(['j-ninas']);
	});

	it('refuses an admin of another household', async () => {
		addEntry('j-shared');
		expect(await removeJournalEntry(deps, foreignAdmin, 'j-shared')).toBe(false);
		expect(await removeJournalEntry(deps, admin, 'j-shared')).toBe(true);
	});

	it('answers an entry that is gone like one the remover may not touch, unlinking nothing', async () => {
		expect(await removeJournalEntry(deps, admin, 'j-never')).toBe(false);
		expect(files).toEqual([]);
		expect(activity()).toEqual([]);
	});
});

describe('removeJournalEntry: what goes with it', () => {
	it('takes the photos inside it, and unlinks their files', async () => {
		addEntry('j-photos');
		t.db
			.insert(schema.photo)
			.values({
				id: 'p-1',
				householdId: H,
				journalEntryId: 'j-photos',
				createdBy: AUTHOR,
				filePath: 'a.jpg',
				thumbPath: 'a-t.jpg',
				mime: 'image/jpeg'
			})
			.run();

		await removeJournalEntry(deps, admin, 'j-photos');

		expect(t.db.select().from(schema.photo).all()).toEqual([]);
		expect(files).toEqual(['a.jpg', 'a-t.jpg']);
	});

	it('takes its mentions along', async () => {
		addEntry('j-mentions');
		t.db
			.insert(schema.journalMention)
			.values({ journalEntryId: 'j-mentions', contactId: 'c-lea' })
			.run();

		await removeJournalEntry(deps, author, 'j-mentions');

		expect(t.db.select().from(schema.journalMention).all()).toEqual([]);
	});

	it("logs an admin's removal once, shared, naming kind, person and both members — never the text", async () => {
		addEntry('j-shared', { title: 'Secret plans', body: 'The surprise party' });

		await removeJournalEntry(deps, admin, 'j-shared');

		const [entry, ...more] = activity();
		expect(more).toEqual([]);
		expect(entry).toMatchObject({
			householdId: H,
			actorId: ADMIN,
			action: 'delete',
			entityType: 'journal_entry',
			entityId: 'j-shared',
			contactId: 'c-kurt',
			visibility: 'shared',
			createdAt: NOW
		});
		expect(JSON.parse(entry!.summary)).toEqual({
			person: 'Kurt',
			authorId: AUTHOR,
			authorName: 'Nina'
		});
		expect(entry!.summary).not.toContain('Secret plans');
		expect(entry!.summary).not.toContain('surprise');
	});

	it('keeps the entry as private as the person when the person is private', async () => {
		addEntry('j-on-secret', { contactId: 'c-secret' });
		await removeJournalEntry(deps, admin, 'j-on-secret');
		expect(activity().map((a) => a.visibility)).toEqual(['private']);
	});

	it('writes the entry in the same transaction as the delete', async () => {
		addEntry('j-shared');
		t.sqlite.exec(
			"CREATE TRIGGER no_log BEFORE INSERT ON activity_log BEGIN SELECT RAISE(ABORT, 'no log'); END"
		);

		await expect(removeJournalEntry(deps, admin, 'j-shared')).rejects.toThrow('no log');
		expect(entryIds()).toEqual(['j-shared']);
		expect(files).toEqual([]);
	});
});

describe('removeUntouchedEntry: only what one save wrote', () => {
	const shape = { sizeBytes: 10, width: 4, height: 3 };
	const written = (over: Partial<Written> = {}): Written => ({
		digest: entryDigest('as saved', ['c-kurt']),
		photos: [shape],
		immichAssetIds: ['asset-1'],
		...over
	});
	const addPhoto = (id: string, sizeBytes: number) =>
		t.db
			.insert(schema.photo)
			.values({
				id,
				householdId: H,
				contactId: 'c-kurt',
				journalEntryId: 'j',
				createdBy: AUTHOR,
				visibility: 'shared',
				filePath: `${id}.webp`,
				thumbPath: `${id}-thumb.webp`,
				mime: 'image/webp',
				width: 4,
				height: 3,
				sizeBytes
			})
			.run();
	const link = (assetId: string) =>
		t.db.insert(schema.journalImmichPhoto).values({ journalEntryId: 'j', assetId }).run();

	it('removes the entry that holds just that, with its files', async () => {
		addEntry('j', { body: 'as saved' });
		addPhoto('p1', 10);
		link('asset-1');
		expect(await removeUntouchedEntry(deps, author, 'j', written())).toBe('removed');
		expect(entryIds()).toEqual([]);
		expect(files).toEqual(['p1.webp', 'p1-thumb.webp']);
	});

	it('removes an entry about the same people, in whatever order the save named them', async () => {
		addEntry('j', { body: 'as saved', subjectKey: 'c-kurt,c-lea' });
		const digest = entryDigest('as saved', ['c-lea', 'c-kurt']);
		expect(await removeUntouchedEntry(deps, author, 'j', written({ digest }))).toBe('removed');
		expect(entryIds()).toEqual([]);
	});

	it.each<[string, () => void]>([
		['text added since', () => addEntry('j', { body: 'as saved\n\nand more' })],
		['a title given since', () => addEntry('j', { body: 'as saved', title: 'Day' })],
		[
			'another photo',
			() => {
				addEntry('j', { body: 'as saved' });
				addPhoto('p1', 11);
			}
		],
		[
			'a second photo like the first',
			() => {
				addEntry('j', { body: 'as saved' });
				addPhoto('p1', 10);
				addPhoto('p2', 10);
			}
		],
		['a person added since', () => addEntry('j', { body: 'as saved', subjectKey: 'c-kurt,c-lea' })],
		[
			'another person than saved',
			() => addEntry('j', { body: 'as saved', contactId: 'c-lea', subjectKey: 'c-lea' })
		],
		[
			'another Immich photo',
			() => {
				addEntry('j', { body: 'as saved' });
				link('asset-2');
			}
		]
	])('keeps an entry with %s, and every file', async (_, arrange) => {
		arrange();
		expect(await removeUntouchedEntry(deps, author, 'j', written())).toBe('changed');
		expect(entryIds()).toEqual(['j']);
		expect(files).toEqual([]);
	});

	it('answers an entry that is not there as gone', async () => {
		expect(await removeUntouchedEntry(deps, author, 'nope', written())).toBe('gone');
	});
});
