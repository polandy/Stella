import { describe, expect, test } from 'bun:test';
import { familyEdges, familyNodes } from './fixtures';
import { formerOnlyNeighbours, personMap, PERSON_MAP_RINGS } from './person-map';
import { ringsFrom } from './rings';
import type { GraphModel } from './types';

const family: GraphModel = { nodes: familyNodes, edges: familyEdges };

describe('personMap', () => {
	test('carries the person, their people, and their people’s people', async () => {
		const map = await personMap(family, 'mara');
		const ids = map.nodes.map((node) => node.id);

		expect(ids).toContain('mara'); // the centre
		expect(ids).toContain('tobias'); // one hop
		expect(ids).toContain('elena'); // two hops, through Tobias
	});

	test('stops at the ring it promises', async () => {
		const map = await personMap(family, 'mara');
		const rings = ringsFrom(map, 'mara');
		for (const node of map.nodes) {
			expect(rings.get(node.id)).toBeLessThanOrEqual(PERSON_MAP_RINGS);
		}
	});

	test('leaves out somebody the person is not connected to at all', async () => {
		const map = await personMap(family, 'mara');
		expect(map.nodes.map((node) => node.id)).not.toContain('ghost');
	});

	test('is smaller than the snapshot it was cut from', async () => {
		// Walter's own slice reaches Mara's household, but not the circle members hanging off it.
		const map = await personMap(family, 'walter');
		expect(map.nodes.length).toBeLessThan(family.nodes.length);
		expect(map.nodes.map((node) => node.id)).not.toContain('doris');
	});

	test('answers an empty map for somebody the viewer’s snapshot does not hold', async () => {
		// The snapshot is access-scoped: an invisible person must not come back as anybody's neighbourhood.
		const map = await personMap(family, 'not-visible-to-me');
		expect(map.nodes).toEqual([]);
		expect(map.edges).toEqual([]);
	});
});

describe('formerOnlyNeighbours', () => {
	const node = (id: string) => ({ id, kind: 'person' as const, label: id });
	const tie = (id: string, target: string, former?: true) => ({
		id,
		source: 'mara',
		target,
		kind: 'relationship' as const,
		category: 'romantic' as const,
		...(former ? { former } : {})
	});
	const graph: GraphModel = {
		nodes: ['mara', 'ex', 'partner', 'both', 'kin'].map(node),
		edges: [
			tie('r1', 'ex', true),
			tie('r2', 'partner'),
			tie('r3', 'both', true),
			tie('r4', 'both'),
			{ id: 'k1', source: 'mara', target: 'kin', kind: 'kinship' }
		]
	};

	test('names the people the centre is joined to by former links alone', () => {
		expect([...formerOnlyNeighbours(graph, 'mara')]).toEqual(['ex']);
	});

	test('leaves out somebody with a current link beside a former one', () => {
		expect(formerOnlyNeighbours(graph, 'mara').has('both')).toBe(false);
	});
});

describe('formerOnlyNeighbours and a widowed tie', () => {
	test('does not count a widowed partner as former', () => {
		const model = {
			nodes: [],
			edges: [
				{
					id: 'w',
					source: 'me',
					target: 'late',
					kind: 'relationship' as const,
					widowed: true as const
				}
			]
		};

		expect([...formerOnlyNeighbours(model, 'me')]).toEqual([]);
	});
});
