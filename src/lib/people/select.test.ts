import { describe, expect, it } from 'bun:test';
import { filterPeople, queryAfterPick, stillNeedsAPick, type SelectablePerson } from './select';

function person(
	overrides: Partial<SelectablePerson> & { id: string; displayName: string }
): SelectablePerson {
	return {
		firstName: null,
		lastName: null,
		nickname: null,
		description: null,
		avatarPhotoId: null,
		...overrides
	};
}

describe('filterPeople', () => {
	const alice = person({ id: '1', displayName: 'Alice Anderson' });
	const bob = person({ id: '2', displayName: 'Bob Baker', nickname: 'Bobby' });
	const zoe = person({ id: '3', displayName: 'Zoé Zimmer' });
	const people = [alice, bob, zoe];

	it('returns everyone for an empty query', () => {
		expect(filterPeople('', people)).toEqual(people);
	});

	it('matches by substring, case-insensitively', () => {
		expect(filterPeople('AND', people)).toEqual([alice]);
	});

	it('matches nicknames', () => {
		expect(filterPeople('bobby', people)).toEqual([bob]);
	});

	it('is diacritic-insensitive', () => {
		expect(filterPeople('zoe', people)).toEqual([zoe]);
	});

	it('ranks a name-start match above a mid-name match', () => {
		const anne = person({ id: '4', displayName: 'Anne Baker' });
		const found = filterPeople('an', [alice, anne]);
		expect(found.map((p) => p.id)).toEqual(['4', '1']);
	});

	it('puts a second first name before a description (docs/dev/02 §2.9)', () => {
		const beat = person({ id: '5', displayName: 'Beat Amsler', description: 'Bruder von Zoé' });
		const eva = person({ id: '6', displayName: 'Eva Zoé Graf', firstName: 'Eva Zoé' });
		expect(filterPeople('zoe', [beat, eva]).map((p) => p.id)).toEqual(['6', '5']);
	});

	it('excludes people who do not match', () => {
		expect(filterPeople('xyz', people)).toEqual([]);
	});
});

// Kept on the emptied text box, `required` would block a filled multi-select form.
describe('stillNeedsAPick', () => {
	it('stops demanding a name once someone is chosen', () => {
		expect(stillNeedsAPick(true, 1)).toBe(false);
		expect(stillNeedsAPick(true, 3)).toBe(false);
	});

	it('demands one while nobody is chosen', () => {
		expect(stillNeedsAPick(true, 0)).toBe(true);
	});

	it('demands nothing from an optional picker', () => {
		expect(stillNeedsAPick(false, 0)).toBe(false);
	});
});

describe('queryAfterPick', () => {
	it('empties the search after a pick, as a one-off lookup does', () => {
		expect(queryAfterPick('Meier', false)).toBe('');
	});

	it('keeps the search when the picker is filling a group from one search', () => {
		expect(queryAfterPick('Meier', true)).toBe('Meier');
	});
});
