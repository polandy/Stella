import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import type { Command, CommandPayloads, CommandType } from '../../../commands/commands';
import { inEnglish } from '../../../i18n/phrase';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { dispatchCommand } from '../commands/dispatch';
import { editJournalEntry } from '../journal/journal';
import { changeSetDb } from '../testing/change-set-db';
import { recordEdit } from './by-hand';
import { pruneChangeSets, undoChangeSet } from './change-sets';
import { CHANGE_SET_RETENTION_MS } from './store';

// A moment saved or edited by hand is a change set of one (docs/dev/02 §2.23).

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
const other = { ...actor, userId: 'u2' };
const { activityIdea, changeSet, contact, entryTag, journalEntry, journalImmichPhoto } = schema;
const { journalMention, journalSubject, photo } = schema;
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0x00]);
const DAY = '2026-12-20';

let world: ReturnType<typeof changeSetDb>;
let deleted: string[];
let logged: unknown[];
let issued: number;
beforeEach(() => {
	logged = [];
	const log = {
		error: (...line: unknown[]) => void logged.push(line),
		warn: () => {},
		info: () => {}
	};
	world = changeSetDb((wiring) => createServices({ ...wiring, log }));
	deleted = [];
	issued = 0;
	// The files are on no disk here: only which of them would go is asked.
	const { media } = world.deps;
	media.delete = async (file) => void deleted.push(file);
	world.services.media.journalPhotoDeps.media.put = async (key) => key;
	const person = { householdId: 'h1', createdBy: 'u1' };
	const people = ['tom', 'mia'].map((id) => ({ ...person, id, displayName: id }));
	world.db.insert(contact).values(people).run();
});

async function send<T extends CommandType>(
	type: T,
	payload: CommandPayloads[T],
	id = `cmd-${++issued}`
) {
	const command = { id, type, payload, issuedAt: world.clock.now() } as Command;
	const outcome = await dispatchCommand(world.commandDeps, actor, command);
	if (outcome.status !== 'applied')
		throw new Error(outcome.status === 'refused' ? inEnglish(outcome.reason) : outcome.status);
	return { id, result: outcome.result };
}

type Capture = CommandPayloads['moment.capture'];
async function capture(over: Partial<Capture> = {}, id?: string) {
	const payload: Capture = {
		body: 'Skated #ice with @{contact:tom}',
		entryDate: DAY,
		visibility: 'shared',
		newPeople: [],
		anchorId: 'lea',
		...over
	};
	const sent = await send('moment.capture', payload, id);
	const { entryId, changeSetId } = sent.result as { entryId: string; changeSetId?: string };
	return { id: sent.id, entryId, setId: changeSetId ?? '' };
}
const attach = (parentId: string) =>
	send('moment.photo', { parentId, image: JPEG, thumb: JPEG, width: 4, height: 3 });

const undo = (id: string, by = actor) => undoChangeSet(world.deps, by, { id });

/** Everything a moment writes; a swept tag made again gets a new id. */
const everything = () => {
	const { db } = world;
	return {
		entries: db.select().from(journalEntry).all(),
		subjects: db.select().from(journalSubject).all(),
		mentions: db.select().from(journalMention).all(),
		tags: db.select({ name: entryTag.name }).from(entryTag).all(),
		photos: db.select().from(photo).orderBy(photo.id).all(),
		immich: db.select().from(journalImmichPhoto).all(),
		plans: db.select().from(activityIdea).all(),
		people: db.select({ id: contact.id, name: contact.displayName }).from(contact).all()
	};
};
const TOO_LATE = 'This can no longer be undone';
async function expectRefused(id: string, by = actor) {
	const outcome = await undo(id, by);
	if (outcome.status !== 'refused') throw new Error('The undo was not refused');
	expect(inEnglish(outcome.reason)).toBe(TOO_LATE);
}

describe('a moment saved by hand', () => {
	it('a moment saved by hand is recorded as a set of one', async () => {
		const { setId, entryId } = await capture();
		const sets = world.db.select().from(changeSet).all();
		expect(sets).toMatchObject([{ id: setId, memberId: 'u1', inverse: '[]', undoneAt: null }]);
		expect(JSON.parse(sets[0]!.moment!)).toMatchObject({ entryId, contactId: 'lea', photos: [] });
	});

	it('undoing it removes the moment and its photo links', async () => {
		const before = everything();
		const { id, setId } = await capture();
		await attach(id);
		await attach(id);
		const files = everything().photos.flatMap((one) => [one.filePath, one.thumbPath]);
		expect(files).toHaveLength(4);
		expect(await undo(setId)).toEqual({ status: 'undone', kept: [] });
		expect(everything()).toEqual(before);
		expect(deleted.toSorted()).toEqual(files.toSorted());
	});

	it('its photo files go only once the undo is committed, not when it is rolled back', async () => {
		const { id, setId } = await capture();
		await attach(id);
		const before = everything();
		const inTransaction: boolean[] = [];
		world.deps.media.delete = async () => void inTransaction.push(world.db.$client.inTransaction);
		const { markUndone } = world.deps.changeSets;
		world.deps.changeSets.markUndone = () => Promise.reject(new Error('locked'));
		await expect(undo(setId)).rejects.toThrow('locked');
		expect(everything()).toEqual(before);
		expect(inTransaction).toEqual([]);
		world.deps.changeSets.markUndone = markUndone;
		expect(await undo(setId)).toEqual({ status: 'undone', kept: [] });
		expect(inTransaction).toEqual([false, false]);
	});

	it('its undo stands, and the logger is told, when the photo files cannot be deleted', async () => {
		const { id, setId } = await capture();
		await attach(id);
		const [only] = everything().photos;
		const cause = new Error('EIO');
		world.deps.media.delete = () => Promise.reject(cause);
		expect(await undo(setId)).toEqual({ status: 'undone', kept: [] });
		expect(logged).toEqual(
			[only!.filePath, only!.thumbPath].map((file) => [
				'deleting a media file failed',
				{ file },
				cause
			])
		);
	});

	it('undoing it takes away the person it added', async () => {
		const before = everything();
		const { setId } = await capture({ body: 'Met @ZoeBerg', newPeople: ['Zoe Berg'] });
		expect(everything().people).toHaveLength(before.people.length + 1);
		expect(await undo(setId)).toEqual({ status: 'undone', kept: [] });
		expect(everything()).toEqual(before);
	});

	it('undoing one that joined the day’s entry puts that entry back, photos and outing too', async () => {
		const first = await capture();
		await attach(first.id);
		const plan = {
			id: 'p1',
			contactId: 'lea',
			createdBy: 'u1',
			title: 'Rink',
			doneAt: 1,
			doneOn: DAY
		};
		world.db.insert(activityIdea).values(plan).run();
		const before = everything();
		world.clock.advance(1000);
		const second = await capture({ body: 'Then #cocoa with @{contact:mia}', planId: 'p1' });
		await attach(second.id);
		expect(second.entryId).toBe(first.entryId);
		expect(everything().photos).toHaveLength(2);
		expect(everything().plans[0]!.momentId).toBe(first.entryId);
		expect(await undo(second.setId)).toEqual({ status: 'undone', kept: [] });
		expect(everything()).toEqual({
			...before,
			plans: [{ ...before.plans[0]!, updatedAt: everything().plans[0]!.updatedAt }]
		});
	});

	it('leaves a moment alone that somebody added to since, and says so', async () => {
		const { entryId, setId } = await capture();
		world.db.update(journalEntry).set({ title: 'Later' }).run();
		const outcome = await undo(setId);
		expect(outcome).toMatchObject({ status: 'undone', kept: [{ type: 'moment.capture' }] });
		expect(everything().entries.map((one) => one.id)).toEqual([entryId]);
	});

	it('another member cannot undo it (the specific refusal)', async () => {
		const { entryId, setId } = await capture();
		await expectRefused(setId, other);
		expect(everything().entries.map((one) => one.id)).toEqual([entryId]);
	});

	it('undoing twice is refused the second time', async () => {
		const { setId } = await capture();
		expect(await undo(setId)).toEqual({ status: 'undone', kept: [] });
		await expectRefused(setId);
	});

	it('a resend names the set of the first run and records no second', async () => {
		const first = await capture({}, 'cmd-same');
		expect(await capture({}, 'cmd-same')).toEqual(first);
		expect(world.db.select().from(changeSet).all()).toHaveLength(1);
	});
});

describe('a moment edited by hand', () => {
	/** As the journal page's `edit` does it: the text and people, then the photos marked for removal. */
	async function edit(
		entryId: string,
		over: {
			body?: string;
			subjectIds?: string[];
			dropPhotos?: string[];
			dropAssets?: string[];
		} = {},
		added: { addedPhotoIds?: string[]; addedAssetIds?: string[] } = {}
	) {
		world.clock.advance(1000);
		const { story, media } = world.services;
		const moment = { contactId: 'lea', entryId, addedPhotoIds: [], addedAssetIds: [], ...added };
		return recordEdit(world.deps, actor, moment, async () => {
			const kept = await editJournalEntry(story.journalDeps, actor, {
				id: entryId,
				title: 'Rink',
				body: over.body ?? 'Fell on the #rink',
				mentionIds: [],
				subjectIds: over.subjectIds ?? ['lea']
			});
			for (const photoId of over.dropPhotos ?? [])
				await media.entryPhotoDeps.entries.deleteOwnEntryPhoto('u1', entryId, photoId);
			for (const assetId of over.dropAssets ?? [])
				await media.ownEntryImmichPhotos.unlinkOwn('u1', entryId, assetId);
			return kept;
		});
	}

	it('undoing an edit restores text, people and day', async () => {
		const { entryId } = await capture({ subjectIds: ['mia'] });
		const before = everything();
		// Lea herself is taken off, so the moment is Tom's now.
		const { changeSetId } = await edit(entryId, { subjectIds: ['tom'] });
		expect(everything().entries).toMatchObject([
			{ body: 'Fell on the #rink', contactId: 'tom', entryDate: DAY }
		]);
		expect(await undo(changeSetId!)).toEqual({ status: 'undone', kept: [] });
		expect(everything()).toEqual(before);
	});

	it('undoing an edit brings back a photo taken off and takes away one added', async () => {
		const { id, entryId } = await capture();
		await attach(id);
		world.db
			.insert(journalImmichPhoto)
			.values({ journalEntryId: entryId, assetId: 'old', addedAt: 5 })
			.run();
		const before = everything();
		const [old] = before.photos;
		const { result } = await attach(id);
		const addedPhotoIds = [String(result)];
		world.db.insert(journalImmichPhoto).values({ journalEntryId: entryId, assetId: 'new' }).run();
		const { changeSetId } = await edit(
			entryId,
			{ dropPhotos: [old!.id], dropAssets: ['old'] },
			{ addedPhotoIds, addedAssetIds: ['new'] }
		);
		expect(everything().photos.map((one) => one.id)).toEqual(addedPhotoIds);
		expect(await undo(changeSetId!)).toEqual({ status: 'undone', kept: [] });
		expect(everything()).toEqual(before);
		expect(deleted).toEqual([]);
	});

	it('leaves the moment alone when it was edited again, or given a photo, since', async () => {
		const { id, entryId } = await capture();
		const first = await edit(entryId);
		await edit(entryId, { body: 'Fell twice' });
		const outcome = await undo(first.changeSetId!);
		expect(outcome).toMatchObject({ status: 'undone', kept: [{ type: 'journal.edit' }] });
		expect(everything().entries[0]!.body).toBe('Fell twice');
		const third = await edit(entryId, { body: 'Fell thrice' });
		await attach(id);
		expect(await undo(third.changeSetId!)).toMatchObject({ kept: [{ type: 'journal.edit' }] });
		expect(everything().entries[0]!.body).toBe('Fell thrice');
	});

	it('leaves it alone when another moment took the place its people had', async () => {
		const { entryId } = await capture();
		const { changeSetId } = await edit(entryId, { subjectIds: ['tom'] });
		await capture({ body: 'Another day out' });
		const before = everything();
		expect(await undo(changeSetId!)).toMatchObject({ kept: [{ type: 'journal.edit' }] });
		expect(everything()).toEqual(before);
	});

	it('an edit that joins another moment offers no set', async () => {
		const toms = await capture({ body: 'Lunch', anchorId: 'tom' });
		const { entryId } = await capture();
		const sets = world.db.select().from(changeSet).all().length;
		expect(await edit(entryId, { subjectIds: ['tom'] })).toEqual({
			entryId: toms.entryId,
			changeSetId: null
		});
		expect(world.db.select().from(changeSet).all()).toHaveLength(sets);
	});

	it('deletes the files of a photo taken off once the set is a day old, never one still shown', async () => {
		const { id, entryId } = await capture();
		await attach(id);
		await attach(id);
		const [gone, stays] = everything().photos;
		await edit(entryId, { dropPhotos: [gone!.id] });
		world.clock.advance(CHANGE_SET_RETENTION_MS);
		await pruneChangeSets(world.deps);
		expect(deleted).toEqual([]);
		world.clock.advance(1);
		expect(await pruneChangeSets(world.deps)).toBe(1);
		expect(deleted.toSorted()).toEqual([gone!.filePath, gone!.thumbPath].toSorted());
		expect(world.db.select().from(photo).where(eq(photo.id, stays!.id)).all()).toHaveLength(1);
	});

	it('logs a file the prune cannot delete and goes on with the others', async () => {
		const { id, entryId } = await capture();
		await attach(id);
		const [gone] = everything().photos;
		await edit(entryId, { dropPhotos: [gone!.id] });
		world.clock.advance(CHANGE_SET_RETENTION_MS + 1);
		const cause = new Error('EIO');
		world.deps.media.delete = async (file) => {
			if (file === gone!.filePath) throw cause;
			deleted.push(file);
		};
		expect(await world.services.offline.pruneChangeSets()).toBe(2);
		expect(deleted).toEqual([gone!.thumbPath]);
		expect(logged).toEqual([['deleting a media file failed', { file: gone!.filePath }, cause]]);
	});

	it('keeps those files while a later set can still bring the photo back', async () => {
		const { id, entryId } = await capture();
		await attach(id);
		const [only] = everything().photos;
		await edit(entryId);
		world.clock.advance(CHANGE_SET_RETENTION_MS / 2);
		const later = await edit(entryId, { body: 'No picture', dropPhotos: [only!.id] });
		world.clock.advance(CHANGE_SET_RETENTION_MS / 2);
		await pruneChangeSets(world.deps);
		expect(deleted).toEqual([]);
		expect(await undo(later.changeSetId!)).toEqual({ status: 'undone', kept: [] });
		expect(everything().photos).toEqual([only!]);
	});
});
