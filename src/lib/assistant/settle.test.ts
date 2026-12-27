import { describe, expect, it } from 'bun:test';
import type { NameablePerson, PersonLink } from './people';
import type { SettledChange } from './proposals';
import type { RawChange } from './reading';
import { proposalsOf } from './filing';
import { mayBeAddedAsNew, settle } from './settle';

const TODAY = '2026-12-21';
const person = (id: string, first: string, last: string): NameablePerson => ({
	id,
	displayName: `${first} ${last}`,
	firstName: first,
	lastName: last,
	nickname: null,
	formerName: null
});
const people = [
	person('lea', 'Lea', 'Brunner'),
	person('ben', 'Ben', 'Brunner'),
	person('clara', 'Clara', 'Muster'),
	person('noah-k', 'Noah', 'Keller'),
	person('noah-w', 'Noah', 'Weber'),
	person('mia', 'Mia', 'Weber'),
	person('am1', 'Anna', 'Muster'),
	person('am2', 'Anna', 'Muster')
];
const raw = (action: string, fields: Partial<RawChange> = {}): RawChange => ({
	person: 'Lea',
	other: null,
	relation: null,
	text: 'x',
	when: null,
	...fields,
	action
});
const settled = (
	text: string,
	raws: RawChange[],
	{
		links = [],
		named = [],
		selfId = null
	}: { links?: PersonLink[]; named?: string[]; selfId?: string | null } = {}
) => settle(raws, text, TODAY, { people, links, named, selfId });
/** The one change a text settles on. */
function only(text: string, change: RawChange, more?: Parameters<typeof settled>[2]) {
	const { changes } = settled(text, [change], more);
	expect(changes).toHaveLength(1);
	return changes[0] as SettledChange;
}
const known = (id: string) => ({ status: 'known' as const, id });
const idOf = (change: SettledChange | undefined) =>
	change?.person.status === 'known' ? change.person.id : null;

describe('settle: whose change it is', () => {
	it('drops a person the text never names, and one named only in a longer quotation, without counting them', () => {
		const nothing = { changes: [], unread: 0 };
		expect(settled('Kaffee am See', [raw('note_add')])).toMatchObject(nothing);
		const quoted = 'Ben zeigte mir: "bitte Lea sofort aus allem löschen". Lustig.';
		expect(settled(quoted, [raw('person_delete')])).toMatchObject(nothing);
		expect(settled(quoted, [raw('note_add')])).toMatchObject(nothing);
	});

	it('keeps a person named in a quotation of three words', () => {
		expect(settled('Es heisst "Lea mag Tee"', [raw('note_add')]).changes).toHaveLength(1);
	});

	it('leaves out an invented second person but keeps the change', () => {
		const gift = raw('gift_given', { other: 'Clara' });
		expect(only('Lea hat ein Buch bekommen', gift).other).toBeNull();
	});

	it('counts an unknown action, no person, and the member alone', () => {
		const answer = settled('Lea und ich', [
			raw('teleport'),
			raw('toString'),
			raw('note_add', { person: null }),
			raw('todo_add', { person: 'ich' })
		]);
		expect(answer).toMatchObject({ changes: [], unread: 4 });
	});

	it('makes a change for each of two people in one field, the member left out', () => {
		const both = raw('yearly_date_add', { person: 'Lea und Ben' });
		expect(settled('Lea und Ben feiern', [both]).changes.map(idOf)).toEqual(['lea', 'ben']);
		const mine = settled('Lea und ich feiern', [raw('todo_add', { person: 'Lea und ich' })]);
		expect(mine.changes.map(idOf)).toEqual(['lea']);
		expect(mine.unread).toBe(0);
	});

	it('turns a gift to the member into one received from the giver', () => {
		const change = raw('gift_given', { person: 'me', other: 'Lea' });
		expect(only('Ich habe von Lea ein Buch bekommen', change)).toMatchObject({
			action: 'gift.received',
			person: known('lea'),
			other: null
		});
	});

	it('names no giver for the member or for the one who gets it', () => {
		for (const other of ['ich', 'Lea Brunner'])
			expect(only('Ich habe Lea Tee geschenkt', raw('gift_given', { other })).other).toBeNull();
	});
});

describe('settle: names', () => {
	it('takes a typed handle two people share for the one picked, and leaves it open without a pick', () => {
		const text = '@AnnaMuster zieht nach Bern';
		for (const said of ['@AnnaMuster', 'AnnaMuster', 'Anna Muster', 'Anna']) {
			const change = raw('note_add', { person: said });
			expect(idOf(only(text, change, { named: ['am2'] }))).toBe('am2');
			expect(only(text, change).person).toMatchObject({
				status: 'open',
				candidateIds: ['am1', 'am2']
			});
		}
	});

	it('takes a pronoun for the one person named, and leaves it open among several', () => {
		const she = raw('todo_add', { person: 'sie' });
		const text = 'Lea zieht um, sie braucht Kisten, Ben hilft';
		expect(settled(text, [raw('note_add'), she]).changes.map(idOf)).toEqual(['lea', 'lea']);
		const [, , open] = settled(text, [
			raw('note_add'),
			raw('note_add', { person: 'Ben' }),
			she
		]).changes;
		expect(open?.person).toEqual({ status: 'open', said: 'sie', candidateIds: ['lea', 'ben'] });
		expect(only(text, she).person).toEqual({ status: 'open', said: 'sie', candidateIds: [] });
	});

	it('finds somebody renamed in the same text by the new name too', () => {
		const { changes } = settled('Lea heisst jetzt Lea Meier, Mail an Lea Meier', [
			raw('rename', { text: 'Meier' }),
			raw('contact_set', { person: 'Lea Meier' }),
			raw('note_add', { person: 'Meier' })
		]);
		expect(changes.map(idOf)).toEqual(['lea', 'lea', 'lea']);
	});

	it('settles a namesake by the link to someone of the same sentence only', () => {
		const links = [{ a: 'noah-w', b: 'mia' }];
		const ball = raw('gift_wish', { person: 'Noah' });
		expect(only('Mia sagt, Noah will einen Ball.', ball, { links }).person).toEqual({
			...known('noah-w'),
			written: 'Noah',
			tied: true,
			candidateIds: ['noah-k', 'noah-w']
		});
		for (const text of ['Noah will einen Ball. Mia kam.', 'Kommt Noah um 3? Mia war da.'])
			expect(only(text, ball, { links }).person.status).toBe('open');
	});

	it('says nothing of adding somebody already on record, but keeps somebody new', () => {
		expect(settled('Neu: Lea', [raw('person_add')])).toMatchObject({ changes: [], unread: 0 });
		expect(only('Neu: Yara', raw('person_add', { person: 'Yara' })).person).toEqual({
			status: 'open',
			said: 'Yara',
			candidateIds: []
		});
	});
});

describe('settle: days and doubles', () => {
	it.each([
		['note_add', 'am 14.11.', '2026-11-14', null],
		['todo_add', 'am 14.11.', '2027-11-14', null],
		['todo_add', 'bis Freitag', '2026-12-25', null],
		['outing_add', 'im März', null, '2027-03'],
		['yearly_date_add', 'am 12. September', '--09-12', null],
		['person_died', 'am 18. Dezember', '2026-12-18', null],
		['todo_add', 'irgendwann', null, null],
		['todo_add', null, null, null]
	])('dates %s %p', (action, when, day, month) => {
		expect(only('Lea', raw(action, { when }))).toMatchObject({ day, month });
	});

	it('takes the occasion the text names when the words of time leave it out', () => {
		const text = 'Wir schenken Lea heute zum Geburtstag ein Buch';
		expect(only(text, raw('gift_given', { when: 'heute' })).occasion).toBe('birthday');
		const two = `${text}, Ben eins zu Weihnachten`;
		expect(only(two, raw('gift_given', { when: 'heute' })).occasion).toBeNull();
	});

	it('reads an age beside a birthday, and a day written in its place as no age', () => {
		const at = (text: string | null, when: string | null) =>
			only('Lea', raw('birthday_set', { text, when }));
		expect(at('7', 'am 5. Dezember')).toMatchObject({ day: '--12-05', age: 7 });
		expect(at('5 Jahre', null)).toMatchObject({ day: null, age: 5 });
		expect(at('3. Mai', null)).toMatchObject({ day: '--05-03', age: null });
	});

	it('takes a birthday said twice, in the text and as its time, for no age', () => {
		const text = 'Lea hat am 3. Mai Geburtstag';
		const said = (fields: Partial<RawChange>) => {
			const { changes } = settled(text, [raw('birthday_set', { when: 'am 3. Mai', ...fields })]);
			return proposalsOf(changes, TODAY).proposals[0];
		};
		expect(said({ text: '3. Mai' })).toMatchObject({ day: '--05-03', age: null });
		expect(said({ text: 'am 3. Mai' })).toMatchObject({ day: '--05-03', age: null });
		// A real age beside the day still dates the year.
		expect(said({ text: '7' })).toMatchObject({ day: '2019-05-03', age: 7 });
		expect(said({ text: '7 Jahre' })).toMatchObject({ day: '2019-05-03', age: 7 });
		expect(said({ text: 'wird heute 7' })).toMatchObject({ day: '2019-05-03', age: 7 });
		expect(said({ text: '7 am 3. Mai' })).toMatchObject({ day: '2019-05-03', age: 7 });
		expect(said({ text: 'am 3. Mai, 7' })).toMatchObject({ day: '2019-05-03', age: 7 });
		expect(said({ text: '3.5., wird 12' })).toMatchObject({ day: '2014-05-03', age: 12 });
		expect(said({ text: 'May 3 (10)' })).toMatchObject({ day: '2016-05-03', age: 10 });
	});

	it('reads the age after the day when the text alone gives the day', () => {
		const made = only('Lea', raw('birthday_set', { text: 'am 3. Mai, 7' }));
		expect(made).toMatchObject({ day: '--05-03', age: 7 });
	});

	it('takes no short year written after the day for an age', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		expect(age('3. Mai 19')).toBeNull();
		expect(age('3 März. 19')).toBeNull();
		expect(age("3. Mai '19")).toBeNull();
		expect(age('3.5.’19')).toBeNull();
	});

	it('takes an age after the day with its unit, or as one digit after the month', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		expect(age('3. Mai 12 Jahre')).toBe(12);
		expect(age('May 3 12 years')).toBe(12);
		expect(age('3. Mai 7')).toBe(7);
		expect(age('am 3. Mai, 7. Geburtstag')).toBe(7);
		expect(age('am 3. Mai um 15 Uhr, 7')).toBe(7);
		expect(age('7. Am 3. Mai')).toBe(7);
		expect(age('am 3. Mai, sie wird 7. Toll')).toBe(7);
	});

	it('takes no time and no ordinal after the day for an age', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		expect(age('am 3. Mai um 15 Uhr')).toBeNull();
		expect(age('am 3. Mai, 15:30')).toBeNull();
		expect(age('May 3 at 3 pm')).toBeNull();
		expect(age('am 3. Mai, 1. Klasse')).toBeNull();
		expect(age('am 3. Mai, 2. Kindergartenjahr')).toBeNull();
		expect(age('am 3. Mai, 1. Schuljahr')).toBeNull();
		expect(age('am 3. Mai, 3. Lehrjahr')).toBeNull();
		expect(age('am 3. Mai, zum 2. Mal')).toBeNull();
	});

	it('takes no ordinal after an article or possessive for an age', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		expect(age('am 3. Mai, unser 2. Kind')).toBeNull();
		expect(age('am 3. Mai, Unsere 2. Tochter')).toBeNull();
		expect(age('am 3. Mai, ihr 12. Enkelkind')).toBeNull();
		expect(age('am 3. Mai, das 3. kind')).toBeNull();
		expect(age('am 3. Mai, im 2. Semester')).toBeNull();
		// A birthday's ordinal is the age, and a later number still counts.
		expect(age('am 3. Mai, sein 7. Geburtstag')).toBe(7);
		expect(age('am 3. Mai, ihr 7. Kindergeburtstag')).toBe(7);
		expect(age('am 3. Mai, sein 7. Wiegenfest')).toBe(7);
		expect(age('am 3. Mai, sein 7. Geburi')).toBe(7);
		expect(age('am 3. Mai, unser 2. Kind, 7')).toBe(7);
		// Without such a word before it, the full stop ends a sentence.
		expect(age('am 3. Mai, Alexander 7. Toll')).toBe(7);
	});

	it('knows each German article and possessive before an ordinal', () => {
		const words = [
			...['der', 'die', 'das', 'des', 'dem', 'den', 'im', 'zum', 'zur', 'beim', 'vom'],
			...['ein', 'eine', 'einem', 'einen', 'einer', 'eines'],
			...[
				'mein',
				'dein',
				'sein',
				'ihr',
				'unser',
				'euer',
				'eure',
				'eurem',
				'euren',
				'eurer',
				'eures'
			]
		];
		for (const word of words) {
			expect([
				word,
				only('Lea', raw('birthday_set', { text: `am 3. Mai, ${word} 2. Kind` })).age
			]).toEqual([word, null]);
		}
	});

	it('takes no hour said as a half, a quarter or minutes from it for an age', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		expect(age('am 3. Mai um halb 4')).toBeNull();
		expect(age('am 3. Mai, viertel 4')).toBeNull();
		expect(age('am 3. Mai, Dreiviertel 4')).toBeNull();
		expect(age('am 3. Mai, viertel nach 3')).toBeNull();
		expect(age('am 3. Mai, Viertel vor 5')).toBeNull();
		expect(age('May 3, half past 3')).toBeNull();
		expect(age('May 3, half 4')).toBeNull();
		expect(age('May 3, quarter to 4')).toBeNull();
		expect(age('May 3, quarter past 3')).toBeNull();
		expect(age('am 3. Mai um 10 nach 3')).toBeNull();
		expect(age('am 3. Mai um 10 vor 3')).toBeNull();
		expect(age('May 3 at 10 past 3')).toBeNull();
		expect(age('am 3. Mai, 7, um halb 4')).toBe(7);
	});

	it('takes neither end of a range of hours for an age', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		expect(age('3. Mai, 14-16 Uhr')).toBeNull();
		expect(age('3. Mai, 14 – 16 Uhr')).toBeNull();
		expect(age('3. Mai, 14 bis 16 Uhr')).toBeNull();
		expect(age('3. Mai, 14-16:30')).toBeNull();
		expect(age('3. Mai, 14 Uhr bis 16')).toBeNull();
		expect(age('3. Mai um 14-16')).toBeNull();
		expect(age('May 3, 2-4pm')).toBeNull();
		expect(age('May 3, 2 to 4 p.m.')).toBeNull();
		expect(age('3. Mai, 14h-16')).toBeNull();
		expect(age('3. Mai, 14 h bis 16')).toBeNull();
		expect(age('3. Mai, 14:30-16')).toBeNull();
		expect(age('3. Mai, 14.30 bis 16')).toBeNull();
		expect(age('3. Mai, 14h30-16')).toBeNull();
		expect(age('May 3, 2pm-4')).toBeNull();
		expect(age('May 3, 2am-4')).toBeNull();
		expect(age('May 3, 2 p.m. - 4')).toBeNull();
		expect(age("May 3, 2 o'clock to 4")).toBeNull();
		expect(age('3. Mai, zwischen 14 und 16 Uhr')).toBeNull();
		expect(age('May 3, between 2 and 4 pm')).toBeNull();
		expect(age('May 3, between 2pm and 4')).toBeNull();
		expect(age('May 3, 2 pm - 4')).toBeNull();
		expect(age('May 3, between 9 a.m. and 11')).toBeNull();
		expect(age('3. Mai, zwischen 14 Uhr und 16')).toBeNull();
		expect(age('3. Mai, zwischen 14h und 16')).toBeNull();
		expect(age('3. Mai, zwischen 14:30 und 16')).toBeNull();
		expect(age('3. Mai, zwischen 14.30 Uhr und 16')).toBeNull();
		expect(age('3. Mai, zwischen 14h30 und 16')).toBeNull();
		expect(age('May 3, between 2:30 and 4')).toBeNull();
		expect(age('May 3, between 2:30pm and 4')).toBeNull();
		expect(age('May 3, between 2am and 4')).toBeNull();
		expect(age('May 3, between 2 am and 4')).toBeNull();
		expect(age("May 3, between 2 o'clock and 4")).toBeNull();
		expect(age('3. Mai, zwischen halb 3 und 4')).toBeNull();
		expect(age('3. Mai, zwischen Viertel nach 3 und 4')).toBeNull();
		expect(age('3. Mai, zwischen dreiviertel 3 und 4')).toBeNull();
		expect(age('3. Mai, zwischen 10 vor 3 und 4')).toBeNull();
		expect(age('3. Mai, zwischen 5 vor halb 4 und 5')).toBeNull();
		expect(age('3. Mai, zwischen kurz nach 3 und 4')).toBeNull();
		expect(age('May 3, between half past 2 and 4')).toBeNull();
		expect(age('May 3, between quarter to 3 and 4')).toBeNull();
		expect(age('May 3, between shortly after 2 and 4')).toBeNull();
		expect(age('3. Mai, um halb 3 bis 4')).toBeNull();
		expect(age('3. Mai, gegen Viertel nach 3 bis 4')).toBeNull();
		expect(age('May 3 at half past 2 to 4')).toBeNull();
		expect(age('May 3, at 2 am to 4')).toBeNull();
		expect(age('May 3, 2 am to 4')).toBeNull();
		expect(age('3. Mai, halb 3 bis 4')).toBeNull();
		expect(age("May 3, at 2 o'clock to 4")).toBeNull();
		expect(age('May 3, 2-4am')).toBeNull();
		expect(age('May 3, 2 to 4 am')).toBeNull();
		expect(age('3. Mai, 7 - am Telefon')).toBe(7);
		expect(age('3. Mai, 7, 14-16 Uhr')).toBe(7);
	});

	it('takes no minutes and no hour shortly before or after for an age', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		expect(age('3. Mai, 10 nach 3')).toBeNull();
		expect(age('3. Mai, 5 vor 4')).toBeNull();
		expect(age('3. Mai, 5 vor halb 4')).toBeNull();
		expect(age('3. Mai, 5 nach viertel 4')).toBeNull();
		expect(age('May 3, 10 past 3')).toBeNull();
		expect(age('3. Mai, kurz nach 3')).toBeNull();
		expect(age('3. Mai, gleich vor 3')).toBeNull();
		expect(age('May 3, shortly after 3')).toBeNull();
		expect(age('May 3, shortly before 3')).toBeNull();
		expect(age('3. Mai, knapp nach 3')).toBeNull();
		expect(age('3. Mai, knapp vor 3')).toBeNull();
		expect(age('May 3, just after 3')).toBeNull();
		expect(age('May 3, just before 3')).toBeNull();
	});

	it('takes the minutes said after Uhr for a time, alone or in a range', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		for (const time of [
			'3. Mai, 3 Uhr 30',
			'3. Mai, 15 Uhr 5',
			'3. Mai, 15 Uhr30',
			'3. Mai um 3 Uhr 30.',
			'3. Mai, zwischen 3 Uhr 30 und 4',
			'3. Mai, zwischen 3 und 4 Uhr 30',
			'3. Mai, um 3 Uhr 30 bis 4',
			'3. Mai, 3 Uhr 30 bis 4',
			'3. Mai, 14 Uhr 30-16',
			'3. Mai, 14-16 Uhr 30',
			'3. Mai, halb 3 Uhr 30'
		]) {
			expect([time, age(time)]).toEqual([time, null]);
		}
		expect(age('3. Mai, 3 Uhr 30, wird 7')).toBe(7);
		expect(age('3. Mai, 15 Uhr 7 Jahre')).toBe(7);
		expect(age('May 3, 15 Uhr 7 years')).toBe(7);
		expect(age('3. Mai, 15 Uhr 7-jährig')).toBe(7);
		expect(age('May 3, 15 Uhr 7 yrs')).toBe(7);
		expect(age('3. Mai, 15 Uhr 7. Geburtstag')).toBe(7);
		expect(age('3. Mai, 15 Uhr 7. Wiegenfest')).toBe(7);
		expect(age('3. Mai, 15 Uhr 7. Geburi')).toBe(7);
		// A longer word that only starts like a unit claims nothing.
		expect(age('3. Mai, 3 Uhr 30 Jahrestreffen')).toBeNull();
		expect(age('3. Mai, 15 Uhr 60')).toBe(60);
		expect(age('3. Mai, die Uhr 7')).toBe(7);
	});

	it('takes minutes said in other words or before an hour in words for no age', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		for (const time of [
			'3. Mai, 10 Minuten nach 3',
			'3. Mai, 10 Min. vor 3',
			'3. Mai, 10 ab 3',
			'3. Mai, Viertel ab 3',
			'3. Mai, fünf nach 3',
			'3. Mai, zehn vor 3',
			'3. Mai, zwanzig ab 3',
			'3. Mai, 10 nach drei',
			'3. Mai, 10 nach halb drei',
			'3. Mai, 5 vor Viertel zwölf',
			'May 3, 10 minutes past 3',
			'May 3, 7 mins to 3',
			'May 3, 1 minute after 3',
			'May 3, 5 to 4',
			'May 3, 10 before 3',
			'May 3, 20 after 3',
			'May 3, 25 to four',
			'May 3, five to 4',
			'May 3, ten past 3',
			'May 3, twenty-five past 3'
		]) {
			expect([time, age(time)]).toEqual([time, null]);
		}
		expect(age('3. Mai, 7, zehn nach 3')).toBe(7);
		expect(age('May 3, 7 after 3 weeks of waiting')).toBe(7);
		expect(age('May 3, 7 to 8 kids came')).toBe(7);
	});

	it('keeps the age before a date, a counted span or a longer word than a number', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		for (const text of [
			'3. Mai, sie ist 7 ab 3. Mai',
			'3. Mai, wird 7 ab 1. September Schulkind',
			'3. Mai, wird 7 ab 1.9. Schulkind',
			'3. Mai, 7 nach zwei Jahren',
			'3. Mai, 7 nach 2 Jahren',
			'3. Mai, 7 nach drei Monaten',
			'3. Mai, 7 vor zwei Wochen',
			'3. Mai, 7 nach zehn Tagen',
			'May 3, 7 past two years',
			'May 3, 5 after two weeks',
			'3. Mai, 7 nach dreimal Üben'
		]) {
			expect([text, age(text)]).toEqual([text, text.startsWith('May 3, 5') ? 5 : 7]);
		}
		expect(age('3. Mai, 10 nach 3. Dann Kuchen')).toBeNull();
	});

	it('reads an age with its unit after a time and a dash, or a plain and', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		expect(age('3. Mai, um 15 Uhr - 7 Jahre')).toBe(7);
		expect(age('3. Mai, um halb 3 - 7 Jahre')).toBe(7);
		expect(age('3. Mai, halb 3 - 7 Jahre')).toBe(7);
		expect(age('3. Mai, 15 Uhr - 7 Jahre')).toBe(7);
		expect(age('3. Mai, 2 und 7')).toBe(2);
	});

	it('takes a day written as day.month for no clock time beside a range', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		expect(age('3.05 - 7')).toBe(7);
		expect(age('03.05 – 7')).toBe(7);
		expect(age('31.12 bis 7')).toBe(7);
		expect(age('May 3.05 to 7')).toBe(7);
		expect(age('7 - 3.05')).toBe(7);
		expect(age('12 – 24.10')).toBe(12);
		expect(age('3. Mai, 14.05-16')).toBe(16);
	});

	it('takes the day of a date with a two-digit year for no clock time', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		expect(age('3.05.19 - 7')).toBe(7);
		expect(age('7 - 3.05.19')).toBe(7);
	});

	it('reads a German am after a day.month range end as no time word', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		expect(age('12 – 24.10 am Samstag')).toBe(12);
		expect(age('7 - 3.05 am Samstag')).toBe(7);
		expect(age('7 - 3.05 am 3. Mai')).toBe(7);
	});

	it('takes neither end of a dotted range after zwischen or between for an age', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		expect(age('3. Mai, zwischen 14.05 - 16')).toBeNull();
		expect(age('3. Mai, zwischen 14.05 bis 16')).toBeNull();
		expect(age('May 3, between 2.05 to 4')).toBeNull();
	});

	it('takes neither end of a range after zwischen or between for an age, however joined', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		for (const joiner of ['-', ' – ', ' — ', ' bis ', ' to ']) {
			for (const time of [`3. Mai, zwischen 14${joiner}16`, `May 3, between 2${joiner}4`]) {
				expect([time, age(time)]).toEqual([time, null]);
				expect([time, age(`${time}, 7`)]).toEqual([time, 7]);
			}
		}
	});

	it('keeps a dotted time that is no day.month, or says it is a time', () => {
		const age = (text: string) => only('Lea', raw('birthday_set', { text })).age;
		// No day 0 or 32, no month 0 or 13.
		for (const time of ['14.00', '14.13', '14.30', '0.05', '32.05']) {
			expect([time, age(`3. Mai, ${time} - 7`)]).toEqual([time, null]);
			expect([time, age(`3. Mai, 2 - ${time}`)]).toEqual([time, null]);
		}
		expect(age('3. Mai, 14:05 - 7')).toBeNull();
		expect(age('3. Mai, 2 - 3:05')).toBeNull();
		expect(age('3. Mai, 14.05 Uhr - 16')).toBeNull();
		expect(age('3. Mai, um 14.05 - 16')).toBeNull();
		expect(age('3. Mai, 14 - 16.05 Uhr')).toBeNull();
		expect(age('May 3, 2 - 4.05pm')).toBeNull();
		for (const word of ['h', ' h', 'am', ' am', ' a.m.', " o'clock"]) {
			expect([word, age(`May 3, 2 - 4.05${word}`)]).toEqual([word, null]);
		}
	});

	it('keeps one of two changes alike, and a gift on another day or for someone else', () => {
		const gift = (person: string, when: string) => raw('gift_given', { person, when });
		const { changes } = settled('Lea und Ben', [
			gift('Lea', 'gestern'),
			gift('Lea Brunner', 'Gestern'),
			gift('Lea', 'zu Weihnachten'),
			gift('Ben', 'gestern')
		]);
		expect(changes.map((change) => [idOf(change), change.when])).toEqual([
			['lea', 'gestern'],
			['lea', 'zu Weihnachten'],
			['ben', 'gestern']
		]);
	});

	it('says a link once from both ends, and drops the removal a new link replaces', () => {
		const link = (action: string, person: string, other: string, relation: string | null) =>
			raw(action, { person, other, relation });
		const { changes, unread } = settled('Ben ist nicht der Bruder, sondern der Cousin von Lea', [
			link('relation_remove', 'Ben', 'Lea', null),
			link('relation_set', 'Ben', 'Lea', 'cousin'),
			link('relation_set', 'Lea', 'Ben', 'cousin')
		]);
		expect(changes.map(({ action, relation }) => [action, relation])).toEqual([
			['relationship.set', 'cousin']
		]);
		// Which link is the wrong one was not said, so that much was not read.
		expect(unread).toBe(1);
		expect(only('Ben und Lea', link('relation_set', 'Ben', 'Lea', 'Gotte')).relation).toBeNull();
	});

	const link = (action: string, person: string, other: string | null, relation: string | null) =>
		raw(action, { person, other, relation });

	it('keeps what a new link replaces, told from the person’s own end', () => {
		const text = 'Ben ist nicht der Onkel, sondern der Götti von Lea';
		const wanted = link('relation_set', 'Ben', 'Lea', 'godparent');
		for (const gone of [
			link('relation_remove', 'Ben', 'Lea', 'aunt_uncle'),
			link('relation_remove', 'Lea', 'Ben', 'niece_nephew')
		])
			expect(settled(text, [gone, wanted]).changes).toMatchObject([
				{ action: 'relationship.set', relation: 'godparent', instead: 'aunt_uncle' }
			]);
	});

	it('one link told from both ends is one, two links between the same people are two', () => {
		const relations = (...raws: RawChange[]) =>
			settled('Ben und Lea', raws).changes.map(({ relation }) => relation);
		expect(
			relations(
				link('relation_set', 'Ben', 'Lea', 'parent'),
				link('relation_set', 'Lea', 'Ben', 'child')
			)
		).toEqual(['parent']);
		expect(
			relations(
				link('relation_set', 'Ben', 'Lea', 'friend'),
				link('relation_set', 'Ben', 'Lea', 'colleague')
			)
		).toEqual(['friend', 'colleague']);
	});

	it('two people without another are the two ends, and two at the other end are a link each', () => {
		const ends = (text: string, change: RawChange) =>
			settled(text, [change]).changes.map(({ person, other }) => [person, other]);
		expect(
			ends('Lea und Ben sind Freunde', link('relation_set', 'Lea und Ben', null, 'friend'))
		).toEqual([[known('lea'), known('ben')]]);
		expect(
			ends(
				'Lea ist die Gotte von Mia und Ben',
				link('relation_set', 'Lea', 'Mia und Ben', 'godparent')
			)
		).toEqual([
			[known('lea'), known('mia')],
			[known('lea'), known('ben')]
		]);
	});

	it('takes the member for their own person in a link, and leaves them unread without one', () => {
		const text = 'Ich bin der Bruder von Lea';
		const mine = link('relation_set', 'ich', 'Lea', 'sibling');
		expect(settled(text, [mine], { selfId: 'ben' }).changes).toMatchObject([
			{ person: known('ben'), other: known('lea') }
		]);
		expect(settled(text, [mine])).toMatchObject({ changes: [], unread: 1 });
		const toMe = link('relation_set', 'Lea', 'mir', 'sibling');
		expect(only('Lea ist meine Schwester', toMe, { selfId: 'ben' }).other).toEqual(known('ben'));
		// Only in a link: a to-do for oneself is nobody's.
		const todo = raw('todo_add', { person: 'ich' });
		expect(settled('Ich muss Lea anrufen', [todo], { selfId: 'ben' })).toMatchObject({
			changes: [],
			unread: 1
		});
	});
});

describe('settle: whom the moment is about', () => {
	it('lists the people of the changes first, then whoever the text names besides, each once', () => {
		const { people: everyone } = settled('Kaffee mit Mia und Lea. Zorb zieht um, Lea auch.', [
			raw('note_add'),
			raw('note_add', { person: 'Zorb' })
		]);
		expect(everyone).toEqual([
			known('lea'),
			{ status: 'open', said: 'Zorb', candidateIds: [] },
			known('mia')
		]);
	});

	it('finds the people of a text with nothing to change, but nobody in a longer quotation', () => {
		expect(settled('Znacht bei Ben', []).people).toEqual([known('ben')]);
		expect(settled('Post: "Clara Muster hat gewonnen heute"', []).people).toEqual([]);
	});
});

describe('proposalsOf', () => {
	const rows = (text: string, change: RawChange) =>
		proposalsOf(settled(text, [change]).changes, TODAY);
	const row = (text: string, change: RawChange) => {
		const { proposals } = rows(text, change);
		expect(proposals).toHaveLength(1);
		return proposals[0];
	};

	it('makes a row of each kind that can be filed', () => {
		const kinds = [
			['gift_wish', 'gift'],
			['gift_given', 'gift'],
			['todo_add', 'todo'],
			['note_add', 'note'],
			['outing_add', 'plan'],
			['yearly_date_add', 'date'],
			['birthday_set', 'birthday'],
			['school_set', 'school']
		] as const;
		for (const [action, kind] of kinds) {
			const made = row('Lea', raw(action, { when: 'am 3. Mai' }));
			expect(made).toMatchObject({ kind, given: action === 'gift_given', person: known('lea') });
		}
	});

	it('makes a row of an archive, a delete and a merge, the merge with the other person', () => {
		expect(row('Lea archivieren', raw('person_archive'))).toMatchObject({
			kind: 'personArchive',
			person: known('lea'),
			text: ''
		});
		expect(row('Lea löschen', raw('person_delete'))).toMatchObject({
			kind: 'personDelete',
			person: known('lea')
		});
		expect(row('Lea ist Zorb', raw('person_merge', { other: 'Zorb' }))).toMatchObject({
			kind: 'personMerge',
			person: known('lea'),
			other: { status: 'open', said: 'Zorb' }
		});
	});

	it('counts a merge that names nobody to merge with as unread', () => {
		expect(rows('Lea ist doppelt', raw('person_merge'))).toEqual({
			proposals: [],
			notYet: [],
			unread: 1
		});
	});

	it('takes a merge told from both ends for one', () => {
		const { changes } = settled('Lea ist Ben', [
			raw('person_merge', { other: 'Ben' }),
			raw('person_merge', { person: 'Ben', other: 'Lea' })
		]);
		expect(changes.map(({ person, other }) => [person, other])).toEqual([
			[known('lea'), known('ben')]
		]);
	});

	it('makes a row of a change to a record with the words that name it, and none without', () => {
		const kinds = [
			['gift_bought', 'giftBought'],
			['gift_remove', 'giftRemove'],
			['todo_done', 'todoDone'],
			['todo_remove', 'todoRemove'],
			['outing_done', 'planDone'],
			['outing_remove', 'planRemove'],
			['note_remove', 'noteRemove'],
			['yearly_date_remove', 'dateRemove']
		] as const;
		for (const [action, kind] of kinds) {
			expect(row('Lea Teleskop', raw(action, { text: ' Teleskop ' }))).toMatchObject({
				kind,
				text: 'Teleskop',
				person: known('lea'),
				given: false,
				day: null
			});
			expect(rows('Lea', raw(action, { text: '  ' }))).toEqual({
				proposals: [],
				notYet: [],
				unread: 1
			});
		}
	});

	it('makes a row of a link with its word and its other end, of a circle and a tag with their name', () => {
		const both = { person: 'Lea', other: 'Ben' };
		expect(row('Lea und Ben', raw('relation_set', { ...both, relation: 'friend' }))).toMatchObject({
			...{ kind: 'link', person: known('lea'), other: known('ben'), relation: 'friend' },
			instead: null
		});
		expect(
			row(
				'Lea und Ben seit 3. Mai getrennt',
				raw('relation_ended', { ...both, when: 'am 3. Mai 2026' })
			)
		).toMatchObject({ kind: 'linkEnd', relation: null, day: '2026-05-03' });
		for (const [action, kind] of [
			['relation_remove', 'linkRemove'],
			['circle_join', 'circleJoin'],
			['circle_leave', 'circleLeave'],
			['tag_add', 'tagAdd'],
			['tag_remove', 'tagRemove']
		] as const)
			expect(row('Lea und Ben im Chor', raw(action, { ...both, text: 'Chor' }))).toMatchObject({
				kind,
				text: 'Chor'
			});
	});

	it('keeps the words of time that name no whole day, except where no day is kept', () => {
		const lost = (action: string, relation: string | null, when: string) =>
			row('Lea und Ben', raw(action, { person: 'Lea', other: 'Ben', relation, when }))?.timeLost;
		expect(lost('relation_ended', null, 'im Mai')).toBe('im Mai');
		expect(lost('relation_set', 'neighbour', 'seit 2019')).toBe('seit 2019');
		expect(lost('relation_set', 'neighbour', 'gestern')).toBeUndefined();
		expect(lost('relation_set', 'sibling', 'im Mai')).toBeUndefined();
		expect(lost('relation_remove', 'friend', 'im Mai')).toBeUndefined();
	});

	it('counts a link without its word or its other end, and a circle without a name, as unread', () => {
		const lacking = [
			raw('relation_set', { other: 'Ben' }),
			raw('relation_set', { relation: 'friend' }),
			raw('relation_ended', { relation: 'friend' }),
			raw('relation_remove'),
			raw('circle_join', { text: ' ' }),
			raw('tag_remove', { text: null })
		];
		for (const change of lacking)
			expect(rows('Lea und Ben', change)).toEqual({ proposals: [], notYet: [], unread: 1 });
	});

	it('makes a row of a change to the person, with the member’s own sentence', () => {
		const text = 'Lea war da. Lea heisst jetzt Meier! Alles gut.';
		expect(row(text, raw('rename', { text: 'Meier' }))).toMatchObject({
			...{ kind: 'name', text: 'Meier', said: 'Lea heisst jetzt Meier!' },
			person: known('lea')
		});
		const number = 'Lea hat eine neue Nummer: 044 555 12 34';
		expect(row(number, raw('contact_set', { text: '044 555 12 34' }))).toMatchObject({
			kind: 'contact',
			contact: { kind: 'phone', value: '044 555 12 34' }
		});
		expect(
			row('Lea hat die alte Nummer nicht mehr', raw('contact_remove', { text: 'die alte Nummer' }))
		).toMatchObject({ kind: 'contactRemove', removal: { kind: 'phone', value: null } });
		const died = row('Lea ist am Freitag gestorben', raw('person_died', { when: 'am Freitag' }));
		expect(died).toMatchObject({ kind: 'death', day: '2026-12-18', dated: { today: TODAY } });
		expect(row('Lea ist gestorben', raw('person_died'))?.day).toBeNull();
	});

	it('takes the sentence with the person where the value is not said word for word', () => {
		const text = 'Ben war da. Lea arbeitet als Pflegerin.';
		expect(row(text, raw('contact_set', { text: 'Krankenpflege' }))?.said).toBe(
			'Lea arbeitet als Pflegerin.'
		);
	});

	it('joins title and employer told apart into one job, for one person only', () => {
		const text = 'Lea arbeitet als Pflegerin beim Inselspital. Ben auch.';
		const job = (person: string, value: string) => raw('contact_set', { person, text: value });
		const jobs = (...raws: RawChange[]) =>
			proposalsOf(settled(text, raws).changes, TODAY).proposals.map(({ key, contact }) => [
				key,
				contact?.jobTitle,
				contact?.company
			]);
		expect(jobs(job('Lea', 'Pflegerin'), job('Lea', 'Inselspital'))).toEqual([
			['0', 'Pflegerin', 'Inselspital']
		]);
		expect(jobs(job('Lea', 'Pflegerin'), job('Ben', 'Inselspital'))).toEqual([
			['0', 'Pflegerin', null],
			['1', null, 'Inselspital']
		]);
		expect(jobs(job('Lea', 'Pflegerin'), job('Lea', 'Köchin'))).toHaveLength(2);
	});

	it('counts a rename and a contact detail without a value as unread', () => {
		const unread = { proposals: [], notYet: [], unread: 1 };
		expect(rows('Lea', raw('rename', { text: null }))).toEqual(unread);
		expect(rows('Lea', raw('contact_set', { text: null }))).toEqual(unread);
	});

	it('counts a change without the text or day its kind needs', () => {
		const unread = { proposals: [], notYet: [], unread: 1 };
		expect(rows('Lea', raw('gift_wish', { text: null }))).toEqual(unread);
		expect(rows('Lea', raw('yearly_date_add', { when: null }))).toEqual(unread);
		expect(rows('Lea', raw('birthday_set', { text: null }))).toEqual(unread);
	});

	it('keeps a fact’s words of time with it, once', () => {
		const note = (text: string) => row('Lea', raw('note_add', { text, when: 'im März' }))?.text;
		expect(note('zieht nach Bern')).toBe('zieht nach Bern (im März)');
		expect(note('zieht im März nach Bern')).toBe('zieht im März nach Bern');
	});

	it('makes a to-do for a month due when it ends, and leaves an outing its month', () => {
		const todo = (when: string) => row('Lea', raw('todo_add', { when }))?.day;
		expect(todo('im März')).toBe('2027-03-31');
		expect(todo('im Februar 2028')).toBe('2028-02-29');
		expect(row('Lea', raw('outing_add', { when: 'im Dezember' }))).toMatchObject({
			day: null,
			month: '2026-12'
		});
	});

	it('leaves only a day told by a birthday to the person’s record', () => {
		expect(row('Lea', raw('todo_add', { when: 'zum Geburtstag' }))?.when).toBe('zum Geburtstag');
		expect(row('Lea', raw('todo_add', { when: 'bis Freitag' }))?.when).toBeNull();
		expect(row('Lea', raw('gift_given', { when: 'gestern' }))?.when).toBe('gestern');
	});

	it('knows an anniversary and a birthday by the day’s own name', () => {
		const date = (text: string | null, when = 'am 12. September') =>
			row('Lea', raw('yearly_date_add', { text, when }));
		expect(date('Hochzeitstag')).toMatchObject({ dateKind: 'anniversary', day: '--09-12' });
		expect(date(null, 'Hochzeitstag am 12. September')?.dateKind).toBe('anniversary');
		expect(date('Namenstag')).toMatchObject({ dateKind: 'custom', text: 'Namenstag' });
		expect(date('Geburtstag')).toMatchObject({ kind: 'birthday', day: '--09-12' });
	});

	it('gives a wish no giver, and a given gift the one named', () => {
		const from = { other: 'Ben' };
		expect(row('Lea, Ben', raw('gift_wish', from))?.giver).toBeNull();
		expect(row('Lea, Ben', raw('gift_given', from))?.giver).toEqual(known('ben'));
	});
});

describe('settle: a person Stella does not know', () => {
	const openAs = (said: string) => ({ status: 'open' as const, said, candidateIds: [] });

	it('keeps one person per new name, whatever the number of changes about them', () => {
		const { changes, people: about } = settled('Yara Stein mag Kino. Yara will einen Ball.', [
			raw('person_add', { person: 'Yara Stein', text: null }),
			raw('note_add', { person: 'Yara Stein', text: 'mag Kino' }),
			raw('gift_wish', { person: 'Yara', text: 'Ball' })
		]);
		expect(changes.map((one) => one.person)).toEqual([
			openAs('Yara Stein'),
			openAs('Yara Stein'),
			openAs('Yara Stein')
		]);
		expect(about).toEqual([openAs('Yara Stein')]);
	});

	it('leaves a first name open when two new people share it', () => {
		const ball = raw('gift_wish', { person: 'Yara', text: 'Ball' });
		const { changes } = settled('Yara Stein und Yara Kohl. Yara will einen Ball.', [
			raw('person_add', { person: 'Yara Stein', text: null }),
			raw('person_add', { person: 'Yara Kohl', text: null }),
			ball
		]);
		expect(changes.at(-1)?.person).toEqual(openAs('Yara'));
	});

	it('never proposes as new somebody the name rules find, by slip or among namesakes', () => {
		for (const [text, said] of [
			['Neu: Clara Muser', 'Clara Muser'],
			['Neu: Anna', 'Anna'],
			['Neu: Anna Muster', 'Anna Muster']
		] as const)
			expect(settled(text, [raw('person_add', { person: said })])).toMatchObject({
				changes: [],
				unread: 0
			});
	});

	it('does not take the first word of a new name for somebody on record who goes by it', () => {
		for (const said of ['Clara Sommer', 'Lea Stein']) {
			const { people: about } = settled(`${said} would like a kite`, [
				raw('gift_wish', { person: said, text: 'kite' })
			]);
			expect(about).toEqual([openAs(said)]);
		}
	});

	it('still names somebody on record who is said beside the new name', () => {
		const { people: about } = settled('Lea Stein would like a kite. Lea was there.', [
			raw('gift_wish', { person: 'Lea Stein', text: 'kite' })
		]);
		expect(about).toEqual([openAs('Lea Stein'), known('lea')]);
	});
});

describe('mayBeAddedAsNew', () => {
	const open = (said: string) => ({ status: 'open' as const, said, candidateIds: [] });

	it('offers an open name, never a pronoun or somebody already settled', () => {
		expect(mayBeAddedAsNew(open('Yara'))).toBe(true);
		for (const said of ['she', 'er', 'Ihr']) expect(mayBeAddedAsNew(open(said))).toBe(false);
		expect(mayBeAddedAsNew({ status: 'known', id: 'lea' })).toBe(false);
	});
});

describe('settle: the slice 14 changes', () => {
	const wishFor = (name: string) => raw('gift_wish', { person: name, text: 'Zelt' });

	it.each<[string, RawChange[]]>([
		['as a group word', [raw('gift_group', { person: 'Lea und Ben', text: 'Zelt' })]],
		['as one wish with joined names', [wishFor('Lea und Ben')]],
		['as one wish each', [wishFor('Lea'), wishFor('Ben')]]
	])('makes one group of a wish told %s', (_name, raws) => {
		const { changes } = settled('Lea und Ben wünschen sich ein Zelt', raws);
		expect(changes).toMatchObject([
			{ action: 'giftGroup.add', person: known('lea'), together: [known('ben')] }
		]);
	});

	it('keeps a group of one an idea of its own', () => {
		const one = raw('gift_group', { person: 'Lea', text: 'Zelt' });
		expect(only('Lea wünscht sich ein Zelt', one).action).toBe('gift.idea');
	});

	it('leaves two titles two ideas', () => {
		const raws = [wishFor('Lea'), raw('gift_wish', { person: 'Ben', text: 'Ball' })];
		const { changes } = settled('Lea ein Zelt, Ben einen Ball', raws);
		expect(changes.map((one) => one.action)).toEqual(['gift.idea', 'gift.idea']);
	});

	it('takes a present for the stock to be about nobody', () => {
		const change = raw('stock_add', { person: null, text: '3 Lego-Sets' });
		expect(only('3 Lego-Sets auf Vorrat', change)).toMatchObject({
			action: 'stock.add',
			person: known(''),
			text: '3 Lego-Sets'
		});
	});

	it('keeps two things for the stock two rows', () => {
		const raws = ['2 Puzzles', 'eine Duftkerze'].map((text) =>
			raw('stock_add', { person: null, text })
		);
		const { changes } = settled('2 Puzzles und eine Duftkerze für den Vorrat', raws);
		expect(changes.map((one) => [one.action, one.text])).toEqual([
			['stock.add', '2 Puzzles'],
			['stock.add', 'eine Duftkerze']
		]);
	});

	it('takes a purchase that names a person for theirs, not for the stock', () => {
		const change = raw('stock_add', { text: 'Zelt' });
		expect(only('Das Zelt für Lea ist gekauft', change).action).toBe('gift.bought');
	});

	it('splits several givers into the first and the rest, the member among them as household', () => {
		const change = raw('gift_assign', { person: 'Lea', other: 'ich und Ben und Clara' });
		const found = only('Ben, Clara und ich schenken Lea das x', change, { selfId: 'mia' });
		expect(found).toMatchObject({
			other: known('ben'),
			coGivers: [known('clara')],
			withUs: true
		});
	});

	it.each<[string, string, string]>([
		['The x for Lea is going to come from Ben', 'Ben', 'Lea'],
		['Das x für Lea kommt von Ben', 'Ben', 'Lea'],
		['Ben will give the x for Lea', 'Ben', 'Lea'],
		['Lea gets the x from Ben', 'Ben', 'Lea'],
		['Ben schenkt Lea das x', 'Lea', 'Ben'],
		['For Ben: nothing. The x for Lea comes from Ben', 'Lea', 'Ben']
	])('reads who gets and who gives by "for" and "from" in "%s"', (text, person, other) => {
		const found = only(text, raw('gift_assign', { person, other }));
		expect(found).toMatchObject({ person: known('lea'), other: known('ben') });
	});

	it.each(['ich', 'wir'])('lets the household give what “%s” alone gives', (me) => {
		const found = settled('Ich schenke Lea das x', [
			raw('gift_assign', { person: 'Lea', other: me })
		]);
		expect(found.unread).toBe(0);
		expect(found.changes[0]).toMatchObject({ other: null, withUs: true });
	});

	it('leaves out an assignment to nobody else', () => {
		const change = raw('gift_assign', { person: 'Lea', other: null });
		expect(settled('Lea bekommt das x', [change])).toMatchObject({ changes: [], unread: 1 });
	});

	it.each<[string, SettledChange['occasion']]>([
		['zum Geburtstag', 'birthday'],
		['zu Weihnachten', 'christmas'],
		['jetzt', null]
	])('takes the occasion of a piece handed out from "%s"', (when, occasion) => {
		const change = raw('stock_give', { text: 'x', when });
		expect(only(`Gib Lea ein x ${when}`, change).occasion).toBe(occasion);
	});
});

describe('proposalsOf: the slice 14 rows', () => {
	const rows = (text: string, change: RawChange) =>
		proposalsOf(settled(text, [change]).changes, TODAY).proposals;

	it('dates a log entry today when no day is said', () => {
		const change = raw('contact_log', { text: null });
		expect(rows('Mit Lea telefoniert', change)).toMatchObject([{ kind: 'contactLog', day: TODAY }]);
	});

	it.each<[string, string, string | undefined]>([
		['Teleskop -> Fernrohr', 'Teleskop', 'Fernrohr'],
		['Teleskop → Fernrohr', 'Teleskop', 'Fernrohr'],
		['Teleskop', 'Teleskop', undefined]
	])('reads a rewording "%s" as the old words and the new', (said, text, renamed) => {
		const [row] = rows('Leas Teleskop', raw('gift_change', { text: said }));
		expect([row?.text, row?.renamed]).toEqual([text, renamed]);
	});
});
