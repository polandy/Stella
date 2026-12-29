import { describe, expect, it } from 'bun:test';
import type { CommandAnswer, JsonCommand } from '../commands/commands';
import { discard, hold, queue, settle, takeBatch, type OutboxItem } from './outbox';
import { FAILURE_SPACING_MS, STUCK_AFTER_FAILURES } from './outbox-failures';
import { keptPhotoCount, photoAnswer, settlePhoto, takePhoto } from './outbox-photos';

const moment = (id: string, body = `moment ${id}`): JsonCommand => ({
	id,
	type: 'moment.capture',
	payload: { body, entryDate: '2026-09-27', visibility: 'shared', newPeople: [] },
	issuedAt: 1
});

describe('photos kept with a moment', () => {
	const photo = (id: string) => ({
		id,
		image: new Blob(['i']),
		thumb: new Blob(['t']),
		width: 4,
		height: 3
	});
	const withPhotos = (id: string, ...photoIds: string[]) =>
		queue([], { command: moment(id), memberId: 'u1', savedAt: 1, photos: photoIds.map(photo) });

	it('sends the picture of a command Stella already applied, and never the command', () => {
		const items = queue([], {
			command: {
				id: 'for-1',
				type: 'stock.pictureFor',
				payload: { stockItemId: 's1' },
				issuedAt: 1
			},
			memberId: 'u1',
			savedAt: 1,
			photos: [photo('p1')],
			delivered: true
		});

		expect(takeBatch(items, 'u1', 10).batch).toEqual([]);
		expect(takePhoto(items, 'u1')?.upload).toMatchObject({
			parentId: 'for-1',
			type: 'stock.photo',
			photo: { id: 'p1' }
		});
	});

	it('keeps a delivered moment until its photos are sent too, and never sends it again', () => {
		let items = settle(
			takeBatch(withPhotos('a', 'p1', 'p2'), 'u1', 10).items,
			[{ id: 'a', status: 'applied', result: {} }],
			0
		);
		expect(items).toHaveLength(1);
		expect(items[0]).toMatchObject({ delivered: true, state: 'pending' });
		expect(takeBatch(items, 'u1', 10).batch).toEqual([]);

		const first = takePhoto(items, 'u1')!;
		expect(first.upload).toMatchObject({
			parentId: 'a',
			type: 'moment.photo',
			photo: { id: 'p1' }
		});
		expect(first.items[0].state).toBe('sending');
		items = settlePhoto(first.items, 'a', 'p1', { id: 'p1', status: 'applied', result: 'ph1' }, 0);

		const second = takePhoto(items, 'u1')!;
		expect(second.upload.photo.id).toBe('p2');
		expect(
			settlePhoto(second.items, 'a', 'p2', { id: 'p2', status: 'applied', result: 'ph2' }, 0)
		).toEqual([]);
	});

	it('sends a kept photo with the capture date it was kept with', () => {
		const dated = { ...photo('p1'), takenAt: '2026-09-27T18:04:00+02:00' };
		const kept = queue([], { command: moment('a'), memberId: 'u1', savedAt: 1, photos: [dated] });
		const delivered = settle(
			takeBatch(kept, 'u1', 10).items,
			[{ id: 'a', status: 'applied', result: {} }],
			0
		);
		expect(takePhoto(delivered, 'u1')?.upload.photo.takenAt).toBe('2026-09-27T18:04:00+02:00');
	});

	it('uploads a photo kept for a gallery into that gallery', () => {
		const gallery = queue([], {
			command: {
				id: 'g',
				type: 'gallery.add',
				payload: { contactId: 'julia', visibility: 'shared' },
				issuedAt: 1
			},
			memberId: 'u1',
			savedAt: 1,
			photos: [photo('p1')]
		});
		const delivered = settle(
			takeBatch(gallery, 'u1', 10).items,
			[{ id: 'g', status: 'applied', result: {} }],
			0
		);
		expect(takePhoto(delivered, 'u1')?.upload).toMatchObject({
			parentId: 'g',
			type: 'gallery.photo'
		});
	});

	it('uploads a photo kept for a circle into that circle’s photos', () => {
		const upload = queue([], {
			command: {
				id: 'k',
				type: 'circleGallery.add',
				payload: { circleId: 'class-1b', role: 'Student', visibility: 'shared' },
				issuedAt: 1
			},
			memberId: 'u1',
			savedAt: 1,
			photos: [photo('p1')]
		});
		const delivered = settle(
			takeBatch(upload, 'u1', 10).items,
			[{ id: 'k', status: 'applied', result: {} }],
			0
		);
		expect(takePhoto(delivered, 'u1')?.upload).toMatchObject({
			parentId: 'k',
			type: 'circleGallery.photo'
		});
	});

	it('does not upload a photo before its moment has arrived', () => {
		expect(takePhoto(withPhotos('a', 'p1'), 'u1')).toBeNull();
	});

	it('keeps the photo waiting when its upload got no answer or a "not now"', () => {
		const delivered = settle(
			takeBatch(withPhotos('a', 'p1'), 'u1', 10).items,
			[{ id: 'a', status: 'applied', result: {} }],
			0
		);
		const lost = settlePhoto(takePhoto(delivered, 'u1')!.items, 'a', 'p1', null, 0);
		expect(lost[0]).toMatchObject({ state: 'pending', delivered: true });
		expect(lost[0].photos.map((p) => p.id)).toEqual(['p1']);
		const busy = settlePhoto(
			takePhoto(lost, 'u1')!.items,
			'a',
			'p1',
			{
				id: 'p1',
				status: 'busy'
			},
			0
		);
		expect(busy[0].state).toBe('pending');
		expect(busy[0]?.attempts).toBeUndefined();
	});

	it('shows a refused photo with the reason; a delivered moment can be discarded but not edited', () => {
		const delivered = settle(
			takeBatch(withPhotos('a', 'p1'), 'u1', 10).items,
			[{ id: 'a', status: 'applied', result: {} }],
			0
		);
		const refused = settlePhoto(
			takePhoto(delivered, 'u1')!.items,
			'a',
			'p1',
			{
				id: 'p1',
				status: 'refused',
				reason: 'Unsupported image format.'
			},
			0
		);
		expect(refused[0]).toMatchObject({
			state: 'refused',
			reason: 'Unsupported image format.',
			delivered: true
		});
		expect(takePhoto(refused, 'u1')).toBeNull();
		expect(hold(refused, 'a')).toBeNull();
		expect(discard(refused, 'a')).toEqual([]);
	});
});

describe('a photo Stella keeps failing on', () => {
	const photo = (id: string) => ({
		id,
		image: new Blob(['i']),
		thumb: new Blob(['t']),
		width: 4,
		height: 3
	});
	const add = (items: OutboxItem[], id: string, ...photoIds: string[]) =>
		queue(items, {
			command: moment(id),
			memberId: 'u1',
			savedAt: 1,
			photos: photoIds.map(photo)
		});
	const deliver = (items: OutboxItem[]) => {
		const { items: sending, batch } = takeBatch(items, 'u1', 10);
		return settle(
			sending,
			batch.map((c) => ({ id: c.id, status: 'applied', result: {} })),
			0
		);
	};
	/** `rounds` uploads of the next photo, a spacing apart, each answered *failed*. */
	function failPhoto(items: OutboxItem[], rounds: number, from = 1): OutboxItem[] {
		let next = items;
		for (let round = from; round < from + rounds; round++) {
			const { items: sending, upload } = takePhoto(next, 'u1')!;
			const answer = { id: upload.photo.id, status: 'failed' } as const;
			next = settlePhoto(
				sending,
				upload.parentId,
				upload.photo.id,
				answer,
				round * FAILURE_SPACING_MS
			);
		}
		return next;
	}

	it(`is stuck after ${STUCK_AFTER_FAILURES} failed rounds, and the next item's photo goes`, () => {
		const items = deliver(add(add([], 'a', 'p1'), 'b', 'p2'));
		const nearly = failPhoto(items, STUCK_AFTER_FAILURES - 1);
		expect(nearly[0]?.state).toBe('pending');
		expect(takePhoto(nearly, 'u1')?.upload.photo.id).toBe('p1');

		const stuck = failPhoto(nearly, 1, STUCK_AFTER_FAILURES);
		expect(stuck[0]).toMatchObject({ state: 'stuck', delivered: true });
		expect(stuck[0]?.photos.map((p) => p.id)).toEqual(['p1']);
		expect(takePhoto(stuck, 'u1')?.upload.photo.id).toBe('p2');
	});

	it('starts its count afresh: failures of its entry or of the photo before it are not its own', () => {
		let items = add([], 'a', 'p1', 'p2');
		for (let round = 1; round < STUCK_AFTER_FAILURES; round++)
			items = settle(
				takeBatch(items, 'u1', 10).items,
				[{ id: 'a', status: 'failed' }],
				round * FAILURE_SPACING_MS
			);
		items = failPhoto(deliver(items), STUCK_AFTER_FAILURES - 1);
		expect(items[0]).toMatchObject({ state: 'pending', attempts: STUCK_AFTER_FAILURES - 1 });

		const { items: sending } = takePhoto(items, 'u1')!;
		items = settlePhoto(sending, 'a', 'p1', { id: 'p1', status: 'applied', result: 'ph1' }, 0);
		expect(failPhoto(items, 1)[0]).toMatchObject({ state: 'pending', attempts: 1 });
	});
});

describe('photoAnswer', () => {
	const TOO_LARGE = 'Too large for this server';
	const applied: CommandAnswer = { id: 'p1', status: 'applied', result: null };

	it('takes Stella’s own answer when the upload got through', () => {
		expect(photoAnswer('p1', 200, applied, TOO_LARGE)).toEqual(applied);
	});

	it('refuses a photo the server turned away as too large, rather than retrying it for ever', () => {
		expect(photoAnswer('p1', 413, null, TOO_LARGE)).toEqual({
			id: 'p1',
			status: 'refused',
			reason: TOO_LARGE
		});
	});

	it('leaves any other failure waiting, since it may pass on the next try', () => {
		expect(photoAnswer('p1', 502, null, TOO_LARGE)).toBeNull();
		expect(photoAnswer('p1', 500, null, TOO_LARGE)).toBeNull();
	});
});

describe('the photo count a kept item shows', () => {
	const withImmich = (immichTokens?: string[]): JsonCommand => ({
		id: 'm1',
		type: 'moment.capture',
		payload: {
			body: 'tea',
			entryDate: '2026-09-27',
			visibility: 'shared',
			newPeople: [],
			...(immichTokens ? { immichTokens } : {})
		},
		issuedAt: 1
	});
	const kept = (command: JsonCommand, photos: number) => ({
		command,
		photos: Array.from({ length: photos }, (_, at) => `p${at}`),
		delivered: false
	});

	it('counts the device’s photos and the Immich photos it refers to', () => {
		expect(keptPhotoCount(kept(withImmich(['t-a', 't-b']), 1))).toBe(3);
		expect(keptPhotoCount(kept(withImmich(), 2))).toBe(2);
	});

	it('counts only the device’s once Stella has the item: the references came with it', () => {
		expect(keptPhotoCount({ ...kept(withImmich(['t-a']), 1), delivered: true })).toBe(1);
	});
});
