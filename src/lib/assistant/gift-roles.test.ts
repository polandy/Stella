import { describe, expect, it } from 'bun:test';
import type { AnswerItem, ReadAnswer } from './answer';
import { giftRolesIn, withGiftRoles } from './gift-roles';

const none = { recipient: null, giver: null, memberGives: false };

describe('giftRolesIn', () => {
	it('reads the subject after the verb as the giver and the dative object as the recipient, whatever comes first', () => {
		expect(
			giftRolesIn(
				'Gestern an @ClaraFests Fest hat @AlexMuster dem @BenBeispiel Pokemon-Karten geschenkt'
			)
		).toEqual({ recipient: 'BenBeispiel', giver: 'AlexMuster', memberGives: false });
		expect(giftRolesIn('Dem @BenBeispiel hat @AlexMuster ein Buch geschenkt')).toEqual({
			recipient: 'BenBeispiel',
			giver: 'AlexMuster',
			memberGives: false
		});
	});

	it('reads the subject of bekommen as the recipient and von as the giver', () => {
		expect(giftRolesIn('@BenBeispiel hat von @AlexMuster Pokemon-Karten bekommen')).toEqual({
			recipient: 'BenBeispiel',
			giver: 'AlexMuster',
			memberGives: false
		});
		expect(giftRolesIn('Heute hat @BenBeispiel ein Buch von @AlexMuster erhalten')).toEqual({
			recipient: 'BenBeispiel',
			giver: 'AlexMuster',
			memberGives: false
		});
	});

	it('reads für and the object right after the verb as the recipient', () => {
		expect(giftRolesIn('@AlexMuster hat für @BenBeispiel ein Buch gekauft und geschenkt')).toEqual({
			recipient: 'BenBeispiel',
			giver: 'AlexMuster',
			memberGives: false
		});
		expect(giftRolesIn('@AlexMuster schenkt @BenBeispiel ein Buch')).toEqual({
			recipient: 'BenBeispiel',
			giver: 'AlexMuster',
			memberGives: false
		});
	});

	it('reads a nominative der before the subject as the subject, not as a dative', () => {
		expect(giftRolesIn('Der @AlexMuster hat @BenBeispiel ein Buch geschenkt')).toEqual({
			recipient: 'BenBeispiel',
			giver: 'AlexMuster',
			memberGives: false
		});
		expect(giftRolesIn('Gestern hat der @AlexMuster der @BenBeispiel ein Buch geschenkt')).toEqual({
			recipient: 'BenBeispiel',
			giver: 'AlexMuster',
			memberGives: false
		});
		// *den* is never a subject: a fronted *den @B* stays the one who gets it.
		expect(giftRolesIn('Den @BenBeispiel hat @AlexMuster ein Buch geschenkt')).toEqual({
			recipient: 'BenBeispiel',
			giver: 'AlexMuster',
			memberGives: false
		});
	});

	it('keeps a fronted dative and a lone der after the verb as the recipient', () => {
		expect(giftRolesIn('Dem @BenBeispiel hat @AlexMuster ein Buch geschenkt')).toEqual({
			recipient: 'BenBeispiel',
			giver: 'AlexMuster',
			memberGives: false
		});
		expect(giftRolesIn('Der Opa hat der @BenBeispiel ein Buch geschenkt')).toEqual({
			recipient: 'BenBeispiel',
			giver: null,
			memberGives: false
		});
	});

	it('looks past an article to the preposition before it', () => {
		const roles = { recipient: 'BenBeispiel', giver: 'AlexMuster', memberGives: false };
		expect(giftRolesIn('Von der @AlexMuster hat @BenBeispiel ein Buch bekommen')).toEqual(roles);
		expect(giftRolesIn('Für die @BenBeispiel hat @AlexMuster ein Buch geschenkt')).toEqual(roles);
		expect(giftRolesIn('@BenBeispiel hat von der @AlexMuster ein Buch bekommen')).toEqual(roles);
		expect(giftRolesIn('@AlexMuster gave a book to the @BenBeispiel')).toEqual(roles);
	});

	it('reads a possessive von as no role, a von with bekommen as the giver', () => {
		expect(giftRolesIn('Die Gotte von @BenBeispiel hat ihr ein Velo geschenkt')).toEqual(none);
		expect(giftRolesIn('Die Gotte von @BenBeispiel hat @ClaraFest ein Velo geschenkt')).toEqual({
			recipient: 'ClaraFest',
			giver: null,
			memberGives: false
		});
		expect(giftRolesIn('@BenBeispiel hat das Velo von @AlexMuster bekommen')).toEqual({
			recipient: 'BenBeispiel',
			giver: 'AlexMuster',
			memberGives: false
		});
	});

	it('reads die or das right after the verb, with no subject yet, as the subject', () => {
		expect(giftRolesIn('Von dem @AlexMuster hat die @BenBeispiel ein Buch bekommen')).toEqual({
			recipient: 'BenBeispiel',
			giver: 'AlexMuster',
			memberGives: false
		});
		expect(giftRolesIn('Gestern hat das @BenBeispiel von @AlexMuster ein Buch bekommen')).toEqual({
			recipient: 'BenBeispiel',
			giver: 'AlexMuster',
			memberGives: false
		});
	});

	it('says nothing when names stand together, so neither role is sure', () => {
		expect(giftRolesIn('@AlexMuster und @ClaraFest haben @BenBeispiel ein Buch geschenkt')).toEqual(
			none
		);
		expect(giftRolesIn('@AlexMuster and @ClaraFest gave @BenBeispiel a book')).toEqual(none);
	});

	it('reads English the same way', () => {
		expect(giftRolesIn('@AlexMuster gave a book to @BenBeispiel')).toEqual({
			recipient: 'BenBeispiel',
			giver: 'AlexMuster',
			memberGives: false
		});
		expect(giftRolesIn('@BenBeispiel got a book from @AlexMuster')).toEqual({
			recipient: 'BenBeispiel',
			giver: 'AlexMuster',
			memberGives: false
		});
	});

	it('reads the member as the giver, naming no giver, when ich or wir give it', () => {
		expect(giftRolesIn('Gestern haben wir @BenBeispiel ein Buch geschenkt')).toEqual({
			recipient: 'BenBeispiel',
			giver: null,
			memberGives: true
		});
		expect(giftRolesIn('Ich habe @BenBeispiel ein Buch geschenkt')).toEqual({
			recipient: 'BenBeispiel',
			giver: null,
			memberGives: true
		});
		expect(giftRolesIn('Wir schenken @BenBeispiel heute ein Buch')).toEqual({
			recipient: 'BenBeispiel',
			giver: null,
			memberGives: true
		});
	});

	it('says nothing without mentions, without a gift verb, or when a role points at two people', () => {
		expect(giftRolesIn('Gestern hat Alex dem Ben ein Buch geschenkt')).toEqual(none);
		expect(giftRolesIn('@AlexMuster hat @BenBeispiel getroffen')).toEqual(none);
		expect(giftRolesIn('')).toEqual(none);
		expect(
			giftRolesIn('@AlexMuster hat dem @BenBeispiel und der @ClaraFest ein Buch geschenkt')
		).toEqual(none);
	});

	it('says nothing of a person both roles point at', () => {
		expect(giftRolesIn('@AlexMuster hat von @AlexMuster ein Buch bekommen')).toEqual(none);
	});
});

const gift = (fields: Partial<AnswerItem>): AnswerItem => ({
	kind: 'gift',
	name: 'AlexMuster',
	ref: 'P1',
	text: 'Buch',
	day: '2026-12-20',
	month: null,
	when: null,
	dateKind: null,
	given: true,
	occasion: null,
	age: null,
	birthYear: null,
	giver: null,
	...fields
});
const answerOf = (...items: AnswerItem[]): ReadAnswer => ({ people: [], items, unread: 0 });

describe('withGiftRoles', () => {
	it('moves a gift filed on its giver to its recipient, keeping the ref the model gave each', () => {
		const read = withGiftRoles(
			answerOf(gift({ name: 'Alex Muster', ref: 'P1', giver: { name: 'Ben', ref: 'P2' } })),
			'Gestern hat @AlexMuster dem @BenBeispiel ein Buch geschenkt.'
		);
		expect(read.items).toEqual([
			gift({ name: '@BenBeispiel', ref: null, giver: { name: '@AlexMuster', ref: 'P1' } })
		]);
	});

	it('keeps the ref of the recipient the model named by the whole handle', () => {
		const read = withGiftRoles(
			answerOf(
				gift({ name: 'Alex Muster', ref: 'P1', giver: { name: 'Ben Beispiel', ref: 'P2' } })
			),
			'Gestern hat @AlexMuster dem @BenBeispiel ein Buch geschenkt.'
		);
		expect(read.items[0]).toMatchObject({
			name: '@BenBeispiel',
			ref: 'P2',
			giver: { name: '@AlexMuster', ref: 'P1' }
		});
	});

	it('reads each gift off the sentence that names it', () => {
		const read = withGiftRoles(
			answerOf(
				gift({ text: 'Buch', name: 'AlexMuster', ref: null }),
				gift({ text: 'Puzzle', name: 'BenBeispiel', ref: null })
			),
			'@AlexMuster hat dem @BenBeispiel ein Buch geschenkt. @BenBeispiel schenkte @ClaraFest ein Puzzle!'
		);
		expect(read.items.map(({ text, name, giver }) => ({ text, name, giver }))).toEqual([
			{ text: 'Buch', name: '@BenBeispiel', giver: { name: '@AlexMuster', ref: null } },
			{ text: 'Puzzle', name: '@ClaraFest', giver: { name: '@BenBeispiel', ref: null } }
		]);
	});

	it('takes the only gift sentence when the title is not in it as written', () => {
		const read = withGiftRoles(
			answerOf(gift({ text: 'Pokémon-Karten', name: 'AlexMuster', ref: null })),
			'Schönes Fest. Gestern hat @AlexMuster dem @BenBeispiel Karten geschenkt.'
		);
		expect(read.items[0]).toMatchObject({ name: '@BenBeispiel', giver: { name: '@AlexMuster' } });
	});

	it('gives the gift to the other mention the model named when only the giver is told', () => {
		const read = withGiftRoles(
			answerOf(gift({ name: 'AlexMuster', ref: 'P1', giver: { name: 'BenBeispiel', ref: 'P2' } })),
			'@BenBeispiel freut sich: von @AlexMuster ein Buch bekommen'
		);
		expect(read.items[0]).toMatchObject({
			name: 'BenBeispiel',
			ref: 'P2',
			giver: { name: '@AlexMuster', ref: 'P1' }
		});
	});

	it('drops a giver the model named when the member gives it', () => {
		const read = withGiftRoles(
			answerOf(gift({ name: 'BenBeispiel', ref: null, giver: { name: 'AlexMuster', ref: null } })),
			'Wir haben @BenBeispiel ein Buch geschenkt'
		);
		expect(read.items[0]).toMatchObject({ name: '@BenBeispiel', giver: null });
	});

	it('leaves the model’s reading where the text says nothing of the roles, and leaves other kinds alone', () => {
		const items = [
			gift({ name: 'Alex', ref: 'P1', giver: { name: 'Ben', ref: 'P2' } }),
			gift({ kind: 'note', text: 'Zieht um', given: false, day: null })
		];
		expect(withGiftRoles(answerOf(...items), 'Alex hat von Ben ein Buch bekommen').items).toEqual(
			items
		);
		expect(
			withGiftRoles(
				answerOf(...items),
				'@AlexMuster hat dem @BenBeispiel ein Buch geschenkt. Und noch eins geschenkt.'
			).items[1]
		).toEqual(items[1]);
	});

	it('keeps a correct model reading when a preposition stands before an article', () => {
		const item = gift({
			name: '@BenBeispiel',
			ref: 'P2',
			giver: { name: '@AlexMuster', ref: 'P1' }
		});
		expect(
			withGiftRoles(answerOf(item), 'Von der @AlexMuster hat @BenBeispiel ein Buch bekommen.').items
		).toEqual([item]);
	});

	it('keeps a correct model reading against a possessive von', () => {
		const item = gift({ name: 'Clara', ref: 'P3', giver: { name: 'Gotte', ref: null } });
		expect(
			withGiftRoles(answerOf(item), 'Die Gotte von @BenBeispiel hat ihr ein Velo geschenkt.').items
		).toEqual([item]);
	});

	it('never swaps onto a giver the model named who is no mention of the sentence', () => {
		const item = gift({ name: 'AlexMuster', ref: 'P1', giver: { name: 'Ben', ref: 'P2' } });
		expect(
			withGiftRoles(answerOf(item), 'Ben hat von @AlexMuster ein Buch bekommen').items
		).toEqual([item]);
	});

	it('keeps the model reading when two givers stand together', () => {
		const item = gift({
			name: '@BenBeispiel',
			ref: 'P2',
			giver: { name: '@AlexMuster', ref: 'P1' }
		});
		expect(
			withGiftRoles(
				answerOf(item),
				'@AlexMuster und @ClaraFest haben @BenBeispiel ein Buch geschenkt.'
			).items
		).toEqual([item]);
	});

	it('keeps a date’s full stops inside the sentence', () => {
		const read = withGiftRoles(
			answerOf(gift({ text: 'Buch', name: 'AlexMuster', ref: null })),
			'@AlexMuster hat am 14.6. dem @BenBeispiel ein Buch geschenkt. @ClaraFest hat ein Spiel bekommen.'
		);
		expect(read.items[0]).toMatchObject({ name: '@BenBeispiel', giver: { name: '@AlexMuster' } });
	});

	it('leaves a gift alone when two sentences tell of gifts and neither names it', () => {
		const item = gift({ text: 'Puzzle', name: 'AlexMuster', ref: null });
		expect(
			withGiftRoles(
				answerOf(item),
				'@AlexMuster hat dem @BenBeispiel ein Buch geschenkt. @ClaraFest hat ein Spiel bekommen.'
			).items
		).toEqual([item]);
	});
});
