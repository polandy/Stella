import { describe, expect, it } from 'bun:test';
import { deathChange, nameChange, type Picks, renamedParts, shownAfter } from './person-change';
import { NOBODY, type RecordedPerson } from './person-facts';

/** The member's choices, none unless a case brings some. */
const picksOf = (text: Record<string, string> = {}, day?: string): Picks => ({
	contactId: 'lea',
	text: (name) => text[name],
	choice: () => undefined,
	day
});
const lea: RecordedPerson = {
	...NOBODY,
	displayName: 'Lea Muster',
	firstName: 'Lea',
	lastName: 'Muster'
};

describe('renamedParts', () => {
	it.each([
		['Meier', 'Lea heisst jetzt Meier', { lastName: 'Meier' }],
		['Lea Meier', 'Lea Muster heisst jetzt Lea Meier', { lastName: 'Meier' }],
		['Lena Meier', 'Lea heisst jetzt Lena Meier', { firstName: 'Lena', lastName: 'Meier' }],
		['von Arx', 'Lea heisst jetzt von Arx', { lastName: 'von Arx' }],
		['Leah', 'Ihr Vorname ist Leah', { firstName: 'Leah' }],
		['Lena', 'Her last name is Lena', { lastName: 'Lena' }],
		['„Lele“', 'Alle nennen Lea nur noch „Lele“', { nickname: 'Lele' }],
		['Lele', 'Lea goes by Lele', { nickname: 'Lele' }]
	])('reads %s in “%s”', (text, said, parts) => {
		expect(renamedParts(text, said, lea)).toEqual(parts);
	});

	it('takes a near spelling of the first name for a correction of it, nearer the last name for that', () => {
		const greta = { displayName: 'Greta Kern', firstName: 'Greta', lastName: 'Kern' };
		expect(renamedParts('Gretha', 'Greta heisst Gretha', greta)).toEqual({ firstName: 'Gretha' });
		expect(renamedParts('Kerns', 'Greta heisst Kerns', greta)).toEqual({ lastName: 'Kerns' });
	});

	it('goes by the shown name when no first name is on record', () => {
		const only = { displayName: 'Greta', firstName: null, lastName: null };
		expect(renamedParts('Greta Kern', '', only)).toEqual({ lastName: 'Kern' });
		expect(renamedParts('Gretha', '', only)).toEqual({ firstName: 'Gretha' });
	});
});

describe('nameChange', () => {
	const rename = (text: string, person = lea, picks = picksOf()) =>
		nameChange(text, `Lea heisst jetzt ${text}`, person, picks);
	const valuesOf = ({ fields }: ReturnType<typeof rename>) =>
		fields.map(({ name, before, after }) => [name, before, after]);

	it('offers the replaced last name as the former one', () => {
		const change = rename('Meier');
		expect(valuesOf(change)).toEqual([
			['lastName', 'Muster', 'Meier'],
			['formerName', null, 'Muster']
		]);
		expect(change.expect).toBe('Muster\n');
		expect(change.command).toEqual({
			type: 'contact.editName',
			payload: { contactId: 'lea', lastName: 'Meier', formerName: 'Muster', keepFormerName: false }
		});
		expect(shownAfter(lea, change.fields, 'de')).toBe('Lea Meier');
	});

	it('sends the former name as the member left it, and none once emptied', () => {
		const former = (typed: string) =>
			rename('Meier', lea, picksOf({ formerName: typed })).command?.payload;
		expect(former('Huber')).toMatchObject({ formerName: 'Huber' });
		expect(former(' ')).toMatchObject({ formerName: null });
	});

	it('offers no former name where there was no last name, or it stays', () => {
		const first = { ...lea, displayName: 'Lea', lastName: null };
		expect(valuesOf(rename('Meier', first))).toEqual([['lastName', null, 'Meier']]);
		expect(rename('Meier', first).expect).toBeNull();
		const nickname = nameChange('Lele', 'Alle nennen sie Lele', lea, picksOf());
		expect(valuesOf(nickname)).toEqual([['nickname', null, 'Lele']]);
		expect(shownAfter(lea, nickname.fields, 'en')).toBe('Lea “Lele” Muster');
	});

	it('has nothing new for the same name, and one for another spelling of it', () => {
		expect(rename('Lea Muster')).toMatchObject({ blocked: 'onRecord', command: null });
		expect(rename('MUSTER').blocked).toBeNull();
	});

	it('asks for an emptied part, and refuses when no name is left', () => {
		expect(rename('Meier', lea, picksOf({ lastName: ' ' }))).toMatchObject({
			blocked: 'empty',
			command: null
		});
		const only = { ...lea, displayName: 'Muster', firstName: null };
		expect(rename('Meier', only, picksOf({ lastName: '' })).blocked).toBe('noName');
	});
});

describe('deathChange', () => {
	const TODAY = '2026-12-23';
	const death = (day: string | null, person: Partial<RecordedPerson> = {}, picked?: string) =>
		deathChange(day, TODAY, { ...lea, ...person }, picksOf({}, picked));

	it('sends the day, or only the death', () => {
		const payload = { contactId: 'lea', deceased: true, day: '2026-12-18' };
		expect(death('2026-12-18').command?.payload).toEqual(payload);
		expect(death(null)).toMatchObject({ expect: null, command: { payload: { day: null } } });
		expect(death('2026-12-18', {}, '').command?.payload).toMatchObject({ day: null });
		expect(death('2026-12-18', {}, '2026-12-17').command?.payload).toMatchObject({
			day: '2026-12-17'
		});
	});

	it('blocks a day ahead or before the birthday, not today, the birthday or one without a year', () => {
		const born = { birthday: '1950-03-04' };
		expect(death('2026-12-24').blocked).toBe('checkDay');
		expect(death('1950-03-03', born)).toMatchObject({ blocked: 'checkDay', command: null });
		expect(death(TODAY).blocked).toBeNull();
		expect(death('1950-03-04', born).blocked).toBeNull();
		expect(death('1950-03-03', { birthday: '--03-04' }).blocked).toBeNull();
	});

	it('has nothing new for a death on record, unless another day is said', () => {
		const dead = { deceased: true, deathDay: '2026-12-18' };
		expect(death('2026-12-18', dead).blocked).toBe('onRecord');
		expect(death(null, dead).blocked).toBe('onRecord');
		expect(death('2026-12-17', dead)).toMatchObject({ blocked: null, expect: '2026-12-18' });
		expect(death('2026-12-17', { deceased: true })).toMatchObject({
			blocked: null,
			expect: 'deceased'
		});
	});

	it('names the partnership the death would end, only while nobody is recorded as dead', () => {
		const partner = { kind: 'marriage' as const, name: 'Anna Brunner' };
		expect(death('2026-12-18', { partner }).widows).toEqual(partner);
		expect(death('2026-12-17', { partner, deceased: true }).widows).toBeNull();
		expect(death('2026-12-18').widows).toBeNull();
	});
});
