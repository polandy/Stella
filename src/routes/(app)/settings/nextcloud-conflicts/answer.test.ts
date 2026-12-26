import { describe, expect, it } from 'bun:test';
import { fixedClock, sequentialIds } from '#lib/server/domain/testing/index.js';
import { anna, b64, JPEG, linkedAnna } from '#lib/server/domain/testing/nextcloud-book.js';
import { answerOf, formOf, routeEvent } from '#lib/server/testing/index.js';
import { actions } from './+page.server';

// Answering a Nextcloud difference (docs/dev/02 §2.16.3): a card's picture Stella cannot keep is refused with why, and the difference keeps waiting.

/** Anna's picture differs, then the phone swaps the card's for a GIF Stella cannot store. */
async function unstorablePictureWaiting() {
	const world = await linkedAnna({
		hasPhoto: true,
		avatar: { photoId: 'mine', path: 'mine.jpg', mime: 'image/jpeg' }
	});
	world.house.files.set('mine.jpg', new Uint8Array([...JPEG, 1]));
	world.book.phone.save('anna.vcf', anna(`PHOTO;ENCODING=b;TYPE=JPEG:${b64(JPEG)}`));
	await world.sync();
	world.book.phone.save('anna.vcf', anna('PHOTO;ENCODING=b;TYPE=GIF:R0lGODlhAQABAAAAACw='));
	await world.sync();
	const { house } = world;
	const conflictAnswerDeps = {
		store: house.store,
		writer: house.writer,
		setAvatar: house.setAvatar,
		clock: fixedClock(2_000),
		ids: sequentialIds()
	};
	const post = (take: 'card' | 'stella') =>
		answerOf(
			actions.answer!(
				routeEvent({
					services: { nextcloud: { conflictAnswerDeps } },
					form: formOf({ contactId: 'p-anna', kind: 'photo', take })
				})
			)
		);
	return { house, post };
}

describe('answering a picture difference', () => {
	it('refuses the card’s picture Stella cannot keep, says why, and keeps it waiting', async () => {
		const { house, post } = await unstorablePictureWaiting();

		expect(await post('card')).toEqual({
			kind: 'fail',
			status: 422,
			data: {
				error:
					'Stella cannot keep the card’s picture: only a JPEG or PNG of up to 400 kB. Change it on the phone, or keep Stella’s.'
			}
		});
		expect(house.conflicts.map((c) => c.conflict.kind)).toEqual(['photo']);
	});

	it('still takes Stella’s side, and then says the difference is gone', async () => {
		const { house, post } = await unstorablePictureWaiting();

		expect(await post('stella')).toEqual({ kind: 'data', data: { answered: 'p-anna' } });
		expect(house.conflicts).toEqual([]);
		expect(await post('card')).toEqual({
			kind: 'fail',
			status: 409,
			data: { error: 'That difference is no longer waiting.' }
		});
	});
});
