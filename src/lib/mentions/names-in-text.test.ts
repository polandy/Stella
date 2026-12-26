import { describe, expect, it } from 'bun:test';
import { nameParts, namesInText } from './names-in-text';

const person = (id: string, firstName: string, lastName: string | null = null) => ({
	id,
	firstName,
	lastName
});

const lena = person('lena', 'Lena', 'Brunner');
const annaM = person('am', 'Anna', 'Muster');
const annaK = person('ak', 'Anna', 'Keller');
const will = person('will', 'Will');
const tom = person('tom', 'Tom');
const mia = person('mia', 'Mia');
const zoe = person('zoe', 'Zoë');
const all = [lena, annaM, annaK, will, tom, mia, zoe];

const found = (body: string, taken: string[] = []) => namesInText(body, all, taken);

describe('names in text', () => {
	it('one person with that first name is offered', () => {
		expect(found('Coffee with Lena.')).toEqual(['lena']);
		expect(found('Met Zoë, then Lena')).toEqual(['zoe', 'lena']);
		expect(found('Lena and Lena again')).toEqual(['lena']);
	});

	it('two people with one first name are offered only with the last name behind it', () => {
		expect(found('Coffee with Anna')).toEqual([]);
		expect(found('Coffee with Anna Keller')).toEqual(['ak']);
		expect(found('Anna Muster’s birthday')).toEqual(['am']);
		expect(found('Anna, Keller was there')).toEqual([]);
		expect(found('Anna met @Keller')).toEqual([]);
	});

	it('a possessive ending still finds the name', () => {
		expect(found("Lena's kite")).toEqual(['lena']);
		expect(found('Tom’s bike')).toEqual(['tom']);
	});

	it('a lower-case word that equals a name is not offered', () => {
		expect(found('we will see')).toEqual([]);
		expect(found('LENA')).toEqual([]);
	});

	it('a part of a longer word is not offered', () => {
		expect(found('Tommy and Anna-Lena')).toEqual([]);
	});

	it('a name inside an @handle is not offered', () => {
		expect(found('Met @Lena and @{contact:Tom} and @LenaBrunner')).toEqual([]);
	});

	it('a person already in the moment is not offered', () => {
		expect(found('Lena and Tom', ['lena'])).toEqual(['tom']);
	});

	it('at most three are offered', () => {
		expect(found('Mia, Tom, Lena and Will', ['mia'])).toEqual(['tom', 'lena', 'will']);
		expect(found('Mia, Tom, Lena and Will')).toEqual(['mia', 'tom', 'lena']);
	});

	it('an empty text offers nobody', () => {
		expect(found('')).toEqual([]);
		expect(found('  ')).toEqual([]);
	});
});

describe('name parts', () => {
	it('keeps the stored parts', () => {
		expect(
			nameParts({ id: 'a', firstName: 'Anna', lastName: null, displayName: 'Anna M' })
		).toEqual({ id: 'a', firstName: 'Anna', lastName: null });
	});

	it('splits a lone display name after its first word', () => {
		expect(
			nameParts({ id: 'a', firstName: null, lastName: null, displayName: 'Anna van Berg' })
		).toEqual({ id: 'a', firstName: 'Anna', lastName: 'van Berg' });
		expect(nameParts({ id: 'o', firstName: null, lastName: null, displayName: 'Oma' })).toEqual({
			id: 'o',
			firstName: 'Oma',
			lastName: null
		});
	});
});
