import { describe, expect, it } from 'bun:test';
import type { Viewer } from '../../access/visibility';
import { fixedClock, sequentialIds } from '../testing';
import { answerConflict, conflictsToShow, type ConflictAnswer } from './conflicts';
import { anna, b64, cardOf, JPEG, linkedAnna, wording } from '../testing/nextcloud-book';

const BERT: Viewer = { id: 'u-bert', householdId: 'h1' };

async function waitingOn(
	change: (world: Awaited<ReturnType<typeof linkedAnna>>) => void,
	over: Parameters<typeof linkedAnna>[0] = {}
) {
	const world = await linkedAnna(over);
	change(world);
	await world.sync();
	const { house } = world;
	const answer = (take: ConflictAnswer['take'], kind: ConflictAnswer['kind'] = 'lastName') =>
		answerConflict(
			{
				store: house.store,
				writer: house.writer,
				setAvatar: house.setAvatar,
				clock: fixedClock(2_000),
				ids: sequentialIds()
			},
			{ viewer: BERT, contactId: 'p-anna', kind, take, wording, locale: 'en' }
		);
	return { ...world, answer };
}

const renamed = ({ book }: Awaited<ReturnType<typeof linkedAnna>>) =>
	book.phone.save('anna.vcf', anna().replace('N:Muster;Anna;;;', 'N:Meier;Anna;;;'));

describe('a conflict answered', () => {
	it('keeping Stella’s writes Stella’s onto the card', async () => {
		const { house, book, sync, answer } = await waitingOn(renamed);
		expect(house.conflicts).toHaveLength(1);

		expect(await answer('stella')).toBe('answered');
		expect(house.conflicts).toEqual([]);
		expect(await sync()).toMatchObject({ written: 1 });
		expect(cardOf(book, 'anna')).toContain('N:Muster;Anna;;;');
		expect(house.people.get('p-anna')!.lastName).toBe('Muster');
	});

	it('taking the card’s name sets it, and the card needs nothing more', async () => {
		const { house, sync, answer } = await waitingOn(renamed);

		expect(await answer('card')).toBe('answered');
		expect(house.people.get('p-anna')!).toMatchObject({
			lastName: 'Meier',
			displayName: 'Anna Meier'
		});
		expect(house.conflicts).toEqual([]);
		expect(house.audits.at(-1)).toMatchObject({
			actorId: BERT.id,
			event: { kind: 'contacts.reviewed', completed: 1 }
		});
		expect(await sync()).toMatchObject({ written: 0 });
	});

	it('taking the card’s birthday sets it', async () => {
		const { house, answer } = await waitingOn(
			({ book }) => book.phone.save('anna.vcf', anna('BDAY:1950-04-08')),
			{ birthday: { value: '1950-04-07', precision: 'full' } }
		);

		expect(await answer('card', 'birthday')).toBe('answered');
		expect(house.people.get('p-anna')!.birthday).toEqual({
			value: '1950-04-08',
			precision: 'full'
		});
	});

	it('taking the card’s picture makes it the person’s photo', async () => {
		const { house, answer } = await waitingOn(
			({ book, house }) => {
				house.files.set('mine.jpg', new Uint8Array([...JPEG, 1]));
				book.phone.save('anna.vcf', anna(`PHOTO;ENCODING=b;TYPE=JPEG:${b64(JPEG)}`));
			},
			{ hasPhoto: true, avatar: { photoId: 'mine', path: 'mine.jpg', mime: 'image/jpeg' } }
		);
		expect(house.conflicts.map((c) => c.conflict.kind)).toEqual(['photo']);

		expect(await answer('card', 'photo')).toBe('answered');
		const avatar = house.people.get('p-anna')!.avatar!;
		expect(house.files.get(avatar.path)).toEqual(JPEG);
		expect(house.conflicts).toEqual([]);
	});

	it('taking a card’s picture Stella cannot store keeps the conflict waiting and the hash as it was', async () => {
		const { house, book, sync, answer } = await waitingOn(
			({ book, house }) => {
				house.files.set('mine.jpg', new Uint8Array([...JPEG, 1]));
				book.phone.save('anna.vcf', anna(`PHOTO;ENCODING=b;TYPE=JPEG:${b64(JPEG)}`));
			},
			{ hasPhoto: true, avatar: { photoId: 'mine', path: 'mine.jpg', mime: 'image/jpeg' } }
		);
		// The phone then swaps it for a GIF, which Stella cannot keep.
		book.phone.save('anna.vcf', anna('PHOTO;ENCODING=b;TYPE=GIF:R0lGODlhAQABAAAAACw='));
		await sync();
		const card = [...house.mirror.values()].find((c) => c.uid === 'anna')!;
		expect(card.vcard).toContain('TYPE=GIF');
		card.stellaHash = 'as-it-was';

		expect(await answer('card', 'photo')).toBe('unstorable');
		expect(house.conflicts.map((c) => c.conflict.kind)).toEqual(['photo']);
		expect(card.stellaHash).toBe('as-it-was');
		expect(house.people.get('p-anna')!.avatar!.photoId).toBe('mine');
	});

	it('twice is answered once', async () => {
		const { house, answer } = await waitingOn(renamed);
		await answer('stella');

		expect(await answer('card')).toBe('gone');
		expect(house.people.get('p-anna')!.lastName).toBe('Muster');
	});

	it('about someone made private meanwhile is not answered', async () => {
		const { house, answer } = await waitingOn(renamed);
		house.people.get('p-anna')!.visibility = 'private';

		expect(await answer('card')).toBe('gone');
		expect(house.people.get('p-anna')!.lastName).toBe('Muster');
	});
});

describe('Stella’s side chosen over a card picture it cannot store', () => {
	const GIF = 'PHOTO;ENCODING=b;TYPE=GIF:R0lGODlhAQABAAAAACw=';
	const STELLAS = new Uint8Array([...JPEG, 1]);

	/** A picture and a name difference wait, then the phone swaps the card's picture for a GIF. */
	async function waitingOnAGif() {
		const world = await waitingOn(
			({ book, house }) => {
				house.files.set('mine.jpg', STELLAS);
				book.phone.save(
					'anna.vcf',
					anna(`PHOTO;ENCODING=b;TYPE=JPEG:${b64(JPEG)}`).replace('N:Muster;', 'N:Meier;')
				);
			},
			{ hasPhoto: true, avatar: { photoId: 'mine', path: 'mine.jpg', mime: 'image/jpeg' } }
		);
		const save = (picture: string, ...more: string[]) =>
			world.book.phone.save('anna.vcf', anna(picture, ...more).replace('N:Muster;', 'N:Meier;'));
		save(GIF);
		await world.sync();
		return { ...world, save };
	}

	it('writes Stella’s picture over it, also once another difference is answered after', async () => {
		const { book, sync, answer } = await waitingOnAGif();
		await answer('stella', 'photo');
		await answer('stella', 'lastName');

		expect(await sync()).toMatchObject({ written: 1 });
		expect(cardOf(book, 'anna')).toContain(`PHOTO;ENCODING=b;TYPE=JPEG:${b64(STELLAS)}\r\n`);
		expect(cardOf(book, 'anna')).not.toContain(GIF);
	});

	it('still writes it when a phone changed something else before the write-out', async () => {
		const { book, sync, answer, save } = await waitingOnAGif();
		await answer('stella', 'photo');
		save(GIF, 'NOTE:hi');
		await sync();
		await answer('stella', 'lastName');

		expect(await sync()).toMatchObject({ written: 1 });
		expect(cardOf(book, 'anna')).toContain(b64(STELLAS));
		expect(cardOf(book, 'anna')).toContain('NOTE:hi');
	});

	it('does not cover another picture the phone puts there after the choice', async () => {
		const { book, sync, answer, save } = await waitingOnAGif();
		await answer('stella', 'photo');
		const other = 'PHOTO;ENCODING=b;TYPE=GIF:R0lGODlhAgACAAAAACw=';
		save(other);
		await sync();
		await answer('stella', 'lastName');
		await sync();

		expect(cardOf(book, 'anna')).toContain(other);
		expect(cardOf(book, 'anna')).not.toContain(b64(STELLAS));
	});

	it('is not chosen by answering only another difference', async () => {
		const { book, sync, answer, house } = await waitingOnAGif();
		house.conflicts.splice(
			house.conflicts.findIndex((c) => c.conflict.kind === 'photo'),
			1
		);
		await answer('stella', 'lastName');

		expect(await sync()).toMatchObject({ written: 1 });
		expect(cardOf(book, 'anna')).toContain('N:Muster;Anna');
		expect(cardOf(book, 'anna')).toContain(GIF);
	});
});

describe('the conflicts shown', () => {
	it('show a picture conflict with both pictures, Stella’s by photo and the card’s inline', async () => {
		const { house } = await waitingOn(
			({ book, house }) => {
				house.files.set('mine.jpg', new Uint8Array([...JPEG, 1]));
				book.phone.save('anna.vcf', anna(`PHOTO;ENCODING=b;TYPE=JPEG:${b64(JPEG)}`));
			},
			{ hasPhoto: true, avatar: { photoId: 'mine', path: 'mine.jpg', mime: 'image/jpeg' } }
		);

		expect(await conflictsToShow({ store: house.store }, BERT)).toEqual([
			{
				contactId: 'p-anna',
				displayName: 'Anna Muster',
				conflict: { kind: 'photo' },
				stellaPhotoId: 'mine',
				cardPicture: `data:image/jpeg;base64,${b64(JPEG)}`
			}
		]);
	});

	it('carry no picture for any other fact', async () => {
		const { house } = await waitingOn(renamed);

		expect(await conflictsToShow({ store: house.store }, BERT)).toEqual([
			{
				contactId: 'p-anna',
				displayName: 'Anna Muster',
				conflict: { kind: 'lastName', stella: 'Muster', card: 'Meier' },
				stellaPhotoId: null,
				cardPicture: null
			}
		]);
	});
});
