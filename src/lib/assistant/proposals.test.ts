import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import { COMMAND_PAYLOAD_SCHEMAS } from '../commands/payloads';
import {
	commandOf,
	datedProposal,
	notYetLines,
	type ItemProposal,
	type Proposal,
	type SettledChange
} from './proposals';
import type { NotYetAction } from './reading';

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

describe('datedProposal', () => {
	const TODAY = '2026-12-21';
	const given = (fields: Partial<ItemProposal>) =>
		proposalOf({ given: true, day: TODAY, ...fields });

	it('dates a given gift by its words, a coming day too, with the years it may be corrected to', () => {
		const gift = given({ when: 'zu Weihnachten', occasion: 'christmas' });
		expect(datedProposal(gift, null, TODAY)).toEqual({
			...gift,
			day: '2026-12-24',
			dated: { years: ['2025-12-24', '2026-12-24'], today: TODAY }
		});
	});

	it('takes the recipient’s birthday, and today while it is not known or nothing is said', () => {
		const birthday = given({ when: 'zum Geburtstag', occasion: 'birthday' });
		expect(datedProposal(birthday, '--01-08', TODAY).day).toBe('2027-01-08');
		expect(datedProposal(birthday, null, TODAY)).toMatchObject({
			day: TODAY,
			occasion: 'birthday',
			dated: { years: [], today: TODAY }
		});
		expect(datedProposal(given({ day: '2020-01-01' }), '--01-08', TODAY).day).toBe(TODAY);
	});

	it('dates a to-do told by a birthday on the coming one, without a day while none is on record', () => {
		const todo = proposalOf({ kind: 'todo', when: 'zum Geburtstag' });
		expect(datedProposal(todo, '1984-05-09', TODAY)).toEqual({ ...todo, day: '2027-05-09' });
		expect(datedProposal({ ...todo, day: '2027-05-09' }, null, TODAY).day).toBeNull();
	});

	it('leaves a wish and every other kind as they are', () => {
		for (const other of [
			proposalOf({ when: 'zu Weihnachten' }),
			proposalOf({ kind: 'todo', day: '2027-01-05' })
		])
			expect(datedProposal(other, null, TODAY)).toBe(other);
	});
});

describe('commandOf', () => {
	const make = (fields: Partial<ItemProposal>, visibility: 'shared' | 'private' = 'shared') =>
		commandOf({ ...proposalOf(fields), kind: fields.kind ?? 'gift' }, 't1', {
			id: 'C1',
			issuedAt: 7,
			visibility
		});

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

	it('files the givers beside the first on a gift given, and puts the next first once it is out', () => {
		const ben = { status: 'known' as const, id: 'ben' };
		const rosa = { status: 'known' as const, id: 'rosa' };
		const given = { given: true, day: '2026-12-20', coGivers: [ben] };
		expect(make({ ...given, giver: rosa }).payload).toMatchObject({
			giver: { contactId: 'rosa' },
			coGivers: [{ contactId: 'ben' }]
		});
		expect(make({ ...given, giver: null }).payload).toMatchObject({
			giver: { contactId: 'ben' },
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
		// `readItem` never gives a given gift without its day; were it to, it stays an idea rather than fail.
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
		const kinds: Partial<ItemProposal>[] = [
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

describe('notYetLines', () => {
	const change = (
		action: NotYetAction,
		fields: Partial<SettledChange> = {}
	): SettledChange<NotYetAction> => ({
		person: { status: 'known', id: 'l1' },
		other: null,
		relation: null,
		text: '',
		when: null,
		day: null,
		month: null,
		occasion: null,
		age: null,
		said: '',
		...fields,
		action
	});
	const lines = (...notYet: SettledChange<NotYetAction>[]) =>
		notYetLines({ notYet, names: { l1: 'Lea Muster', b1: 'Ben Muster' } });

	it('names the person by their shown name and says whose page to link', () => {
		expect(lines(change('person.archive', { text: 'Chor' }))).toEqual([
			{ action: 'person.archive', name: 'Lea Muster', other: null, personId: 'l1' }
		]);
	});

	it('keeps an open name as written, without a page', () => {
		const person = { status: 'open' as const, said: 'Yara', candidateIds: [] };
		expect(lines(change('person.add', { person }))).toEqual([
			{ action: 'person.add', name: 'Yara', other: null, personId: null }
		]);
	});

	it('says the same thing once, and another action or other person apart', () => {
		const ben = { status: 'known' as const, id: 'b1' };
		expect(
			lines(
				change('person.delete', { text: 'Chor' }),
				change('person.delete', { text: 'Turnverein' }),
				change('person.merge'),
				change('person.merge', { other: ben })
			).map(({ action, other }) => [action, other])
		).toEqual([
			['person.delete', null],
			['person.merge', null],
			['person.merge', 'Ben Muster']
		]);
	});

	it('is empty without any', () => expect(lines()).toEqual([]));
});
