import { describe, expect, test } from 'bun:test';
import { matchPeople, peopleOf, SUGGESTION_LIMIT } from './people-search';
import type { GraphModel } from './types';

const graph: GraphModel = {
	nodes: [
		{ id: 'z', kind: 'person', label: 'Zora' },
		{ id: 'k', kind: 'circle', label: 'Kegelclub' },
		{ id: 'a', kind: 'person', label: 'Anna' },
		{ id: 'm', kind: 'person', label: 'Mara' }
	],
	edges: []
};

describe('peopleOf', () => {
	test('lists the people only, by name', () => {
		expect(peopleOf(graph)).toEqual([
			{ id: 'a', displayName: 'Anna' },
			{ id: 'm', displayName: 'Mara' },
			{ id: 'z', displayName: 'Zora' }
		]);
	});
});

describe('matchPeople', () => {
	const people = peopleOf(graph);

	test('finds a name whatever its accents, either way round (docs/dev/02 §2.9)', () => {
		const accented = [
			{ id: 'n', displayName: 'Noémie Vasseur' },
			{ id: 'b', displayName: 'Noemie Brissac' }
		];
		expect(matchPeople(accented, 'noemie').map((p) => p.id)).toEqual(['n', 'b']);
		expect(matchPeople(accented, 'NOÉMIE').map((p) => p.id)).toEqual(['n', 'b']);
		expect(matchPeople(accented, 'vasseur').map((p) => p.id)).toEqual(['n']);
	});

	test('suggests nobody until something is typed', () => {
		expect(matchPeople(people, '')).toEqual([]);
		expect(matchPeople(people, '   ')).toEqual([]);
	});

	test('matches anywhere in the name, whatever the case, ignoring surrounding spaces', () => {
		expect(matchPeople(people, ' AR ').map((p) => p.id)).toEqual(['m']);
		expect(matchPeople(people, 'a').map((p) => p.id)).toEqual(['a', 'm', 'z']);
	});

	test('suggests a handful at most', () => {
		const many = Array.from({ length: SUGGESTION_LIMIT + 3 }, (_, i) => ({
			id: `p${i}`,
			displayName: `Person ${i}`
		}));
		expect(matchPeople(many, 'person')).toHaveLength(SUGGESTION_LIMIT);
		expect(SUGGESTION_LIMIT).toBe(6);
	});
});
