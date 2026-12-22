import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import { COMMAND_PAYLOAD_SCHEMAS } from '../commands/payloads';
import type { AnswerItem } from './answer';
import { commandOf, datedGift, settleAnswer, type Proposal } from './proposals';

const person = (id: string, first: string, last: string | null) => ({
	id,
	displayName: last ? `${first} ${last}` : first,
	firstName: first,
	lastName: last,
	nickname: null,
	formerName: null
});
const people = [
	person('a1', 'Anna', 'Müller'),
	person('a2', 'Anna', 'Keller'),
	person('t1', 'Tom', 'Brunner')
];
const refs = new Map([
	['P1', 'a1'],
	['P2', 'a2'],
	['P3', 't1']
]);
const item = (fields: Partial<AnswerItem>): AnswerItem => ({
	kind: 'gift',
	name: 'Tom',
	ref: 'P3',
	text: 'x',
	day: null,
	month: null,
	when: null,
	dateKind: null,
	given: false,
	occasion: null,
	age: null,
	birthYear: null,
	giver: null,
	...fields
});

describe('settleAnswer', () => {
	it('settles each proposal’s person and numbers the proposals', () => {
		const settled = settleAnswer(
			{
				people: [],
				items: [item({ text: 'Fondue-Set' }), item({ name: 'Anna', ref: null, text: 'Buch' })],
				unread: 0
			},
			people,
			refs,
			[]
		);
		expect(settled.proposals).toEqual([
			{
				key: '0',
				kind: 'gift',
				person: { status: 'known', id: 't1' },
				text: 'Fondue-Set',
				day: null,
				month: null,
				when: null,
				dateKind: null,
				given: false,
				occasion: null,
				age: null,
				birthYear: null,
				giver: null,
				previous: null,
				dated: null
			},
			{
				key: '1',
				kind: 'gift',
				person: { status: 'open', said: 'Anna', candidateIds: ['a1', 'a2'] },
				text: 'Buch',
				day: null,
				month: null,
				when: null,
				dateKind: null,
				given: false,
				occasion: null,
				age: null,
				birthYear: null,
				giver: null,
				previous: null,
				dated: null
			}
		]);
	});

	it('lists everyone the moment is about once, the named people and the proposals’ alike', () => {
		const settled = settleAnswer(
			{
				people: [
					{ name: 'Tom', ref: 'P3' },
					{ name: 'Tom Brunner', ref: 'P3' },
					{ name: 'Lukas', ref: null },
					{ name: 'lukas', ref: null }
				],
				items: [item({}), item({ name: 'Anna Keller', ref: null })],
				unread: 0
			},
			people,
			refs,
			[]
		);
		expect(settled.people).toEqual([
			{ status: 'known', id: 't1' },
			{ status: 'open', said: 'Lukas', candidateIds: [] },
			{ status: 'known', id: 'a2' }
		]);
	});

	it('gives nothing for an empty answer', () => {
		expect(settleAnswer({ people: [], items: [], unread: 0 }, people, refs, [])).toEqual({
			people: [],
			proposals: []
		});
	});
});

const proposalOf = (fields: Partial<Proposal>): Proposal => ({
	key: '0',
	kind: 'gift',
	person: { status: 'known', id: 't1' },
	text: 'Fondue-Set',
	day: null,
	month: null,
	when: null,
	dateKind: null,
	given: false,
	occasion: null,
	age: null,
	birthYear: null,
	giver: null,
	previous: null,
	dated: null,
	...fields
});

describe('settleAnswer – the link to the other person of the sentence', () => {
	const roster = [
		person('n1', 'Noah', 'Alt'),
		person('n2', 'Noah', 'Neu'),
		person('m', 'Mia', 'Neu')
	];
	const links = [{ a: 'n2', b: 'm' }];
	const both = {
		people: [
			{ name: 'Noah', ref: null },
			{ name: 'Mia', ref: null }
		],
		items: [],
		unread: 0
	};
	const settle = (text: string) =>
		settleAnswer(both, roster, new Map(), [], { text, links }).people;

	it('takes the namesake linked to the one named in the same sentence', () => {
		expect(settle('Noah und Mia waren da.')).toEqual([
			{ status: 'known', id: 'n2', written: 'Noah', tied: true, candidateIds: ['n1', 'n2'] },
			{ status: 'known', id: 'm' }
		]);
	});

	it('leaves the name open when the linked one is named in another sentence only', () => {
		expect(settle('Noah war da. Mia kam am 3. Mai.')[0]).toEqual({
			status: 'open',
			said: 'Noah',
			candidateIds: ['n1', 'n2']
		});
	});

	it.each([
		'Noah wird 9! Mia war krank.',
		'Kommt Noah um 3? Mia war krank.',
		'Noah wird 9... Mia war krank.',
		'Noah wird 9; Mia war krank.'
	])('ends the sentence in %p, so the next one settles nobody', (text) => {
		expect(settle(text)[0]?.status).toBe('open');
	});

	it('ties a gift’s recipient to its giver', () => {
		const settled = settleAnswer(
			{
				people: [],
				items: [item({ name: 'Noah', ref: null, giver: { name: 'Mia', ref: null } })],
				unread: 0
			},
			roster,
			new Map(),
			[],
			{ text: 'Mia hat Noah etwas geschenkt', links }
		);
		expect(settled.proposals[0]?.person).toEqual({
			status: 'known',
			id: 'n2',
			written: 'Noah',
			tied: true,
			candidateIds: ['n1', 'n2']
		});
	});

	it('keeps a corrected spelling apart from the same person written right', () => {
		const settled = settleAnswer(
			{
				people: [
					{ name: 'Noah Alt', ref: null },
					{ name: 'Noha Alt', ref: null }
				],
				items: [],
				unread: 0
			},
			roster,
			new Map(),
			[]
		);
		expect(settled.people.map((choice) => (choice.status === 'known' ? choice.said : ''))).toEqual([
			undefined,
			'Noha Alt'
		]);
	});
});

describe('datedGift', () => {
	const TODAY = '2026-12-21';
	const given = (fields: Partial<Proposal>) => proposalOf({ given: true, day: TODAY, ...fields });

	it('dates a given gift by its words, a coming day too, with the years it may be corrected to', () => {
		const gift = given({ when: 'zu Weihnachten', occasion: 'christmas' });
		expect(datedGift(gift, null, TODAY)).toEqual({
			...gift,
			day: '2026-12-24',
			dated: { years: ['2025-12-24', '2026-12-24'], today: TODAY }
		});
	});

	it('takes the recipient’s birthday, and today while it is not known or nothing is said', () => {
		const birthday = given({ when: 'zum Geburtstag', occasion: 'birthday' });
		expect(datedGift(birthday, '--01-08', TODAY).day).toBe('2027-01-08');
		expect(datedGift(birthday, null, TODAY)).toMatchObject({
			day: TODAY,
			occasion: 'birthday',
			dated: { years: [], today: TODAY }
		});
		expect(datedGift(given({ day: '2020-01-01' }), '--01-08', TODAY).day).toBe(TODAY);
	});

	it('leaves a wish and every other kind as they are', () => {
		for (const other of [
			proposalOf({ when: 'zu Weihnachten' }),
			proposalOf({ kind: 'todo', day: '2027-01-05' })
		])
			expect(datedGift(other, null, TODAY)).toBe(other);
	});
});

describe('commandOf', () => {
	const make = (fields: Partial<Proposal>, visibility: 'shared' | 'private' = 'shared') =>
		commandOf(proposalOf(fields), 't1', { id: 'C1', issuedAt: 7, visibility });

	it('turns each kind into the command that already exists, in the composer’s visibility', () => {
		expect(make({ kind: 'note', text: 'Zieht nach Bern' }, 'private')).toEqual({
			id: 'C1',
			type: 'note.add',
			issuedAt: 7,
			payload: { contactId: 't1', body: 'Zieht nach Bern', visibility: 'private', isPinned: false }
		});
		expect(make({ kind: 'gift' }).payload).toEqual({
			contactId: 't1',
			state: 'idea',
			title: 'Fondue-Set',
			note: null,
			url: null,
			givenOn: null,
			occasion: null,
			when: null,
			visibility: 'shared',
			giver: null,
			coGivers: []
		});
		expect(make({ kind: 'todo', text: 'Anrufen', day: '2026-12-04' }).payload).toEqual({
			contactId: 't1',
			title: 'Anrufen',
			dueOn: '2026-12-04',
			visibility: 'shared'
		});
		expect(make({ kind: 'todo', text: 'Anrufen' }).payload).toMatchObject({ dueOn: null });
	});

	it('files a given gift as given on its day, with its occasion', () => {
		expect(
			make({ kind: 'gift', text: 'Buch', given: true, day: '2026-12-20', occasion: 'birthday' })
				.payload
		).toEqual({
			contactId: 't1',
			state: 'given',
			title: 'Buch',
			note: null,
			url: null,
			givenOn: '2026-12-20',
			occasion: 'birthday',
			when: null,
			visibility: 'shared',
			giver: null,
			coGivers: []
		});
	});

	it('files a gift given on a coming day as given', () => {
		expect(make({ given: true, day: '2999-12-24', occasion: 'christmas' }).payload).toMatchObject({
			state: 'given',
			givenOn: '2999-12-24',
			occasion: 'christmas'
		});
	});

	it('files a wish as an idea, never with a day or an occasion', () => {
		expect(
			make({ kind: 'gift', given: false, day: '2026-12-20', occasion: 'birthday' }).payload
		).toMatchObject({ state: 'idea', givenOn: null, occasion: null });
		// `readAnswer` never gives a given gift without its day; were it to, it stays an idea rather than fail.
		expect(make({ kind: 'gift', given: true, day: null }).payload).toMatchObject({
			state: 'idea',
			givenOn: null
		});
	});

	it('labels only a custom date, and keeps a yearless one yearly', () => {
		expect(
			make({ kind: 'date', text: 'Geburtstag', day: '--06-14', dateKind: 'birthday' }).payload
		).toEqual({
			contactId: 't1',
			kind: 'birthday',
			label: null,
			date: '--06-14',
			recursYearly: true,
			remind: true
		});
		expect(
			make({ kind: 'date', text: 'Einzug', day: '2027-03-01', dateKind: 'custom' }).payload
		).toMatchObject({
			kind: 'custom',
			label: 'Einzug'
		});
	});

	it('dates an outing on its day, else in its month, else not at all', () => {
		expect(make({ kind: 'plan', day: '2027-03-06' }).payload).toMatchObject({
			when: { kind: 'on_date', on: '2027-03-06' }
		});
		expect(make({ kind: 'plan', month: '2027-03' }).payload).toMatchObject({
			when: { kind: 'in_month', on: '2027-03' }
		});
		expect(make({ kind: 'plan' }).payload).toMatchObject({ when: null });
	});

	it('files a birthday with its day as the birthday date, an age alone as the estimated birth year', () => {
		expect(make({ kind: 'birthday', day: '2021-10-17', age: 5, previous: '--10-18' })).toEqual({
			id: 'C1',
			issuedAt: 7,
			type: 'date.add',
			payload: {
				contactId: 't1',
				kind: 'birthday',
				label: null,
				date: '2021-10-17',
				recursYearly: true,
				remind: true
			}
		});
		expect(make({ kind: 'birthday', age: 5, birthYear: '2021' })).toEqual({
			id: 'C1',
			issuedAt: 7,
			type: 'contact.birthEstimate',
			payload: { contactId: 't1', year: '2021' }
		});
	});

	it('files a school stage as the person’s school field', () => {
		expect(make({ kind: 'school', text: '2. Klasse (2026/27)' })).toEqual({
			id: 'C1',
			issuedAt: 7,
			type: 'field.add',
			payload: { contactId: 't1', kind: 'school', label: null, value: '2. Klasse (2026/27)' }
		});
	});

	it('builds payloads the command schemas take as they are', () => {
		const kinds: Partial<Proposal>[] = [
			{ kind: 'note' },
			{ kind: 'gift' },
			{ kind: 'gift', given: true, day: '2026-12-20', occasion: 'christmas' },
			{ kind: 'todo', day: '2026-12-04' },
			{ kind: 'date', day: '--06-14', dateKind: 'birthday' },
			{ kind: 'plan', month: '2027-03' },
			{ kind: 'birthday', day: '2021-10-17', age: 5 },
			{ kind: 'birthday', age: 5, birthYear: '2021' },
			{ kind: 'school', text: '1. Kindergartenjahr (2026/27)' }
		];
		for (const fields of kinds) {
			const command = make(fields);
			const schema = COMMAND_PAYLOAD_SCHEMAS[command.type];
			expect(v.safeParse(schema, command.payload).issues).toBeUndefined();
		}
	});
});

describe('a gift’s giver', () => {
	const giftFrom = (giver: AnswerItem['giver']) =>
		settleAnswer(
			{ people: [], items: [item({ given: true, day: '2026-12-20', giver })], unread: 0 },
			people,
			refs,
			[]
		);

	it('settles the giver as it settles the person, and counts them among the moment’s people', () => {
		const settled = giftFrom({ name: 'Anna Keller', ref: 'P2' });
		expect(settled.proposals[0]?.giver).toEqual({ status: 'known', id: 'a2' });
		expect(settled.people).toEqual([
			{ status: 'known', id: 't1' },
			{ status: 'known', id: 'a2' }
		]);
		expect(giftFrom({ name: 'Anna', ref: null }).proposals[0]?.giver).toEqual({
			status: 'open',
			said: 'Anna',
			candidateIds: ['a1', 'a2']
		});
		expect(giftFrom(null).proposals[0]?.giver).toBeNull();
		// A ref that fits nobody, with no name beside it, leaves nobody to ask about.
		expect(giftFrom({ name: '', ref: 'P9' }).proposals[0]?.giver).toBeNull();
	});

	const file = (giver: Proposal['giver']) =>
		commandOf(
			{
				key: '0',
				kind: 'gift',
				person: { status: 'known', id: 't1' },
				giver,
				text: 'Buch',
				day: '2026-12-20',
				month: null,
				when: null,
				dateKind: null,
				given: true,
				occasion: null,
				age: null,
				birthYear: null,
				previous: null,
				dated: null
			},
			't1',
			{ id: 'C1', issuedAt: 7, visibility: 'shared' }
		).payload;

	it('files a known giver as the gift’s giver, in a payload the command takes', () => {
		const payload = file({ status: 'known', id: 'a2' });
		expect(payload).toMatchObject({ state: 'given', giver: { contactId: 'a2' }, coGivers: [] });
		expect(v.safeParse(COMMAND_PAYLOAD_SCHEMAS['gift.add'], payload).success).toBe(true);
	});

	it('files no giver for one still open, none named, or the gift’s own person', () => {
		expect(file({ status: 'open', said: 'Anna', candidateIds: ['a1', 'a2'] })).toMatchObject({
			giver: null
		});
		expect(file(null)).toMatchObject({ giver: null });
		expect(file({ status: 'known', id: 't1' })).toMatchObject({ giver: null });
	});
});
