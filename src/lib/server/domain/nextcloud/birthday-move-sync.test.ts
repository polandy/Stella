import { describe, expect, it } from 'bun:test';
import { withoutBirthday } from '../../db/birthday-move';
import { anna, cardOf, setup } from '../testing/nextcloud-book';
import { BOOK, person } from '../testing/nextcloud-household';

// After the move (ADR-152) a linked card's last seen birthday is forgotten and the book read in full once, so a card that says another day lands as a conflict instead of being written over.

const MOVED = { value: '1950-04-07', precision: 'full' } as const;

/** Anna linked to a card with `bday`, then moved: the person holds the birthday a row held, the card's base no BDAY. */
async function movedAnna(bday: string | null) {
	const world = setup({ 'anna.vcf': bday ? anna(`BDAY:${bday}`) : anna() });
	await world.sync();
	world.house.add(
		person('p-anna', {
			firstName: 'Anna',
			lastName: 'Muster',
			displayName: 'Anna Muster',
			fields: [{ kind: 'phone', value: '+41 79 111 22 33', label: 'Mobile' }]
		})
	);
	world.house.links.set('anna', 'p-anna');
	await world.sync();
	// What the migration does: the birthday row lands in the profile, the card forgets its birthday and the sync where it stopped.
	world.house.people.get('p-anna')!.birthday = { ...MOVED };
	for (const card of world.house.mirror.values()) {
		card.vcard = withoutBirthday(card.vcard);
		card.etag = '';
	}
	await world.house.store.saveSyncToken('h1', BOOK, null, 0);
	return world;
}

describe('a linked card after the birthday moved', () => {
	it('that says another day is a conflict, and neither side is written over', async () => {
		const { house, book, sync } = await movedAnna('1950-04-08');
		await sync();
		expect(house.conflicts.map((c) => c.conflict)).toEqual([
			{ kind: 'birthday', stella: MOVED, card: { value: '1950-04-08', precision: 'full' } }
		]);
		expect(house.people.get('p-anna')!.birthday).toEqual(MOVED);
		expect(cardOf(book, 'anna')).toContain('BDAY:1950-04-08');
		expect(await sync()).toMatchObject({ written: 0 });
	});

	it('that says the same day is in step, with nothing to write', async () => {
		const { house, book, sync } = await movedAnna('1950-04-07');
		const synced = await sync();
		expect(house.conflicts).toEqual([]);
		expect(cardOf(book, 'anna')).toContain('BDAY:1950-04-07');
		expect(synced).toMatchObject({ written: 0 });
		expect(await sync()).toMatchObject({ written: 0 });
	});

	it('without a birthday gets the moved one written out, once', async () => {
		const { house, book, sync } = await movedAnna(null);
		expect(await sync()).toMatchObject({ written: 1 });
		expect(house.conflicts).toEqual([]);
		expect(cardOf(book, 'anna')).toContain('BDAY:1950-04-07');
		expect(await sync()).toMatchObject({ written: 0 });
	});
});
