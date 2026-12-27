import { describe, expect, it } from 'bun:test';
import { genderSaid, gendersIn } from './gender-said';

describe('gendersIn', () => {
	it.each([
		['Lea ist weiblich', ['female']],
		['Das Geschlecht von Lea ist Frau', ['female']],
		['Kim ist divers', ['diverse']],
		['Kim is non-binary', ['diverse']],
		['Kim ist nicht männlich, sondern weiblich', ['female']],
		['Kim is no longer female', []],
		['Kim ist nicht mehr männlich', []],
		['Lea ist weiblich, Ben männlich', ['female', 'male']]
	] as const)('reads %s', (text, genders) => {
		expect(gendersIn(text)).toEqual([...genders]);
	});

	it.each([
		'Lea ist eine tolle Frau',
		'Sie heisst Lea',
		'He met the man next door',
		'Weiblichkeit war das Thema'
	])('reads none in %s', (text) => {
		expect(gendersIn(text)).toEqual([]);
	});
});

describe('genderSaid', () => {
	it('takes the one the model read where the sentence says it', () => {
		expect(genderSaid('männlich', 'Lea ist weiblich, Ben männlich')).toBe('male');
		expect(genderSaid('female', 'Lea ist weiblich')).toBe('female');
	});

	it('takes the one the sentence says where the model names none', () => {
		expect(genderSaid('', 'Lea ist weiblich')).toBe('female');
	});

	it('is none where the model read another than the sentence says', () => {
		expect(genderSaid('male', 'Lea ist weiblich')).toBeNull();
		expect(genderSaid('female', 'Lea war da')).toBeNull();
	});
});
