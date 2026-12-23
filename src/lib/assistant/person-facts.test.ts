import { describe, expect, it } from 'bun:test';
import { againstRecord, type FactProposal, type RecordedFacts, schoolYearOf } from './person-facts';

const TODAY = '2026-12-20';
const nothing: RecordedFacts = { birthday: null, birthYear: null, school: null };
const birthday = (fields: Partial<FactProposal>): FactProposal => ({
	kind: 'birthday',
	text: '',
	day: '2021-10-17',
	age: 5,
	birthYear: null,
	previous: null,
	...fields
});
const school = (text: string): FactProposal => ({
	kind: 'school',
	text,
	day: null,
	age: null,
	birthYear: null,
	previous: null
});
const weigh = (proposal: FactProposal, recorded: Partial<RecordedFacts>) =>
	againstRecord(proposal, { ...nothing, ...recorded }, TODAY);

describe('schoolYearOf', () => {
	it('starts the school year in August', () => {
		expect(schoolYearOf('2026-07-31')).toBe('2025/26');
		expect(schoolYearOf('2026-08-01')).toBe('2026/27');
		expect(schoolYearOf('2099-12-31')).toBe('2099/00');
	});
});

describe('againstRecord', () => {
	it('keeps a fact nothing is on record for, without a previous value', () => {
		expect(weigh(birthday({}), {})).toEqual(birthday({}));
		expect(weigh(school('2. Klasse (2026/27)'), {})).toEqual(school('2. Klasse (2026/27)'));
	});

	it('drops a birthday already on record, also when only its day is said', () => {
		expect(weigh(birthday({}), { birthday: '2021-10-17' })).toBeNull();
		expect(weigh(birthday({ day: '--10-17', age: null }), { birthday: '2021-10-17' })).toBeNull();
		expect(weigh(birthday({ day: '--10-17', age: null }), { birthday: '--10-17' })).toBeNull();
	});

	it('shows the recorded birthday a different one replaces', () => {
		expect(weigh(birthday({}), { birthday: '--10-18' })?.previous).toBe('--10-18');
		expect(weigh(birthday({}), { birthday: '2020-10-17' })?.previous).toBe('2020-10-17');
		expect(
			weigh(birthday({ day: '--10-17', age: null }), { birthday: '2021-10-18' })?.previous
		).toBe('2021-10-18');
	});

	it('shows the estimated year a full birthday replaces, but not one a yearless day sits beside', () => {
		expect(weigh(birthday({}), { birthYear: '2020' })?.previous).toBe('2020');
		expect(
			weigh(birthday({ day: '--10-17', age: null }), { birthYear: '2020' })?.previous
		).toBeNull();
	});

	it('dates the recorded day by an age said alone', () => {
		const ageOnly = birthday({ day: null, age: 5, birthYear: '2021' });
		expect(weigh(ageOnly, { birthday: '--10-17' })).toEqual({
			...ageOnly,
			day: '2021-10-17',
			birthYear: null,
			previous: '--10-17'
		});
		expect(weigh(ageOnly, { birthday: '2021-10-17' })).toBeNull();
		expect(weigh(ageOnly, { birthday: '2019-10-17' })?.day).toBe('2021-10-17');
	});

	it('drops an age alone that gives the estimate on record, and shows one that changes it', () => {
		const ageOnly = birthday({ day: null, age: 5, birthYear: '2021' });
		expect(weigh(ageOnly, { birthYear: '2021' })).toBeNull();
		expect(weigh(ageOnly, { birthYear: '2020' })?.previous).toBe('2020');
	});

	it('compares school stages without their school year or case', () => {
		expect(weigh(school('2. Klasse (2026/27)'), { school: '2. klasse (2025/26)' })).toBeNull();
		expect(weigh(school('2. Klasse (2026/27)'), { school: '1. Klasse (2025/26)' })?.previous).toBe(
			'1. Klasse (2025/26)'
		);
	});

	it('passes any other kind through untouched', () => {
		const note = { ...school('Zieht nach Bern'), kind: 'note' };
		expect(weigh(note, { school: 'Zieht nach Bern' })).toBe(note);
	});
});
