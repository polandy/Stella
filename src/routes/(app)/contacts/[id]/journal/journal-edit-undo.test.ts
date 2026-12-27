import { beforeEach, describe, expect, it } from 'bun:test';
import {
	changeSet,
	contact,
	journalEntry,
	journalImmichPhoto,
	photo
} from '#lib/server/db/schema/index.js';
import { undoChangeSet } from '#lib/server/domain/change-sets/change-sets.js';
import { changeSetDb } from '#lib/server/domain/testing/change-set-db.js';
import { createServices } from '#lib/server/services/app-services.js';
import { answerOf, formOf, MEMBER, routeEvent } from '#lib/server/testing/index.js';
import { ACTION_HEADER } from '#lib/undo/submit-action.js';
import { actions } from './+page.server';

// An edit sent by the page's script answers the change set its toast takes back (docs/dev/02 §2.23).

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as const };
let world: ReturnType<typeof changeSetDb>;
let deleted: string[];

beforeEach(() => {
	world = changeSetDb(createServices);
	deleted = [];
	world.services.media.entryPhotoDeps.media.delete = async (file) => void deleted.push(file);
	const own = { contactId: 'lea', createdBy: 'u1' };
	const { db } = world;
	db.insert(contact)
		.values({ id: 'tom', householdId: 'h1', createdBy: 'u1', displayName: 'Tom' })
		.run();
	for (const [id, contactId] of [
		['e1', 'lea'],
		['e2', 'tom']
	] as const) {
		const day = { entryDate: '2026-12-20', subjectKey: contactId };
		db.insert(journalEntry)
			.values({ ...own, ...day, id, contactId, body: `Old ${id}` })
			.run();
	}
	const files = { filePath: 'p1.jpg', thumbPath: 'p1-thumb.jpg', mime: 'image/jpeg' };
	db.insert(photo)
		.values({ ...own, ...files, id: 'p1', householdId: 'h1', journalEntryId: 'e1' })
		.run();
});

function edit(fields: Record<string, string | string[]>, { scripted = true } = {}) {
	const event = routeEvent<Parameters<NonNullable<typeof actions.edit>>[0]>({
		services: world.services,
		params: { id: 'lea' },
		user: MEMBER,
		form: formOf({ id: 'e1', body: 'New', removePhotoIds: 'p1', ...fields })
	});
	if (scripted) event.request.headers.set(ACTION_HEADER, 'true');
	return answerOf(actions.edit!(event));
}
const state = () => ({
	entries: world.db.select().from(journalEntry).all(),
	photos: world.db.select().from(photo).all(),
	immich: world.db.select().from(journalImmichPhoto).all()
});

describe('edit, sent by the page’s script', () => {
	it('answers the set that puts the text and the photo back, whose file stays until then', async () => {
		const before = state();
		const answer = await edit({});
		const [set] = world.db.select().from(changeSet).all();
		expect(answer).toEqual({ kind: 'data', data: { changeSetId: set!.id } });
		expect(state().entries.find(({ id }) => id === 'e1')?.body).toBe('New');
		expect(state().photos).toEqual([]);
		expect(deleted).toEqual([]);
		const { changeSetDeps } = world.services.changeSets;
		expect(await undoChangeSet(changeSetDeps, actor, { id: set!.id })).toEqual({
			status: 'undone',
			kept: []
		});
		expect(state()).toEqual(before);
	});

	it('takes the pictures the editor stored for this edit away again, and only those', async () => {
		const { db } = world;
		const [had] = state().photos;
		db.insert(photo)
			.values({ ...had!, id: 'p2', filePath: 'p2.jpg', thumbPath: 'p2-thumb.jpg' })
			.run();
		for (const assetId of ['had', 'picked'])
			db.insert(journalImmichPhoto).values({ journalEntryId: 'e1', assetId }).run();
		const answer = await edit({
			removePhotoIds: [],
			addedPhotoIds: ['p2'],
			addedAssetIds: ['picked']
		});
		expect(state().photos.map(({ id }) => id)).toEqual(['p1', 'p2']);
		const [set] = db.select().from(changeSet).all();
		expect(answer).toEqual({ kind: 'data', data: { changeSetId: set!.id } });
		await undoChangeSet(world.services.changeSets.changeSetDeps, actor, { id: set!.id });
		expect(state().photos.map(({ id }) => id)).toEqual(['p1']);
		expect(state().immich.map(({ assetId }) => assetId)).toEqual(['had']);
	});

	it('answers no set when the moment joined another one, and deletes the photo at once', async () => {
		expect(await edit({ subjectIds: 'tom' })).toEqual({
			kind: 'data',
			data: { changeSetId: null }
		});
		expect(state().entries.map(({ id }) => id)).toEqual(['e2']);
		expect(deleted).toEqual(['p1.jpg', 'p1-thumb.jpg']);
	});
});

describe('edit, without script', () => {
	it('keeps no set, as no toast could offer it, and goes back to the journal', async () => {
		expect(await edit({}, { scripted: false })).toEqual({
			kind: 'redirect',
			status: 303,
			location: '/contacts/lea/journal'
		});
		expect(world.db.select().from(changeSet).all()).toEqual([]);
		expect(deleted).toEqual(['p1.jpg', 'p1-thumb.jpg']);
	});
});
