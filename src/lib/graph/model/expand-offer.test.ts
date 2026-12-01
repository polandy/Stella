import { describe, expect, it } from 'bun:test';
import { expandWouldAdd } from './expand-offer';
import { familyEdges, familyNodes } from './fixtures';
import type { GraphModel } from './types';

const graph: GraphModel = { nodes: familyNodes, edges: familyEdges };
const shown = (ids: string[], edgeIds: string[]): GraphModel => ({
	nodes: familyNodes.filter((n) => ids.includes(n.id)),
	edges: familyEdges.filter((e) => edgeIds.includes(e.id))
});

describe('expandWouldAdd', () => {
	it('offers it when only people are missing', () => {
		expect(expandWouldAdd(graph, shown(['mara', 'peter'], ['r3']), 'peter')).toBe(true);
	});

	it('offers it when only a line among people already shown is missing', () => {
		const map = shown(['kegel', 'mara', 'sarah', 'jonas', 'doris'], ['m1']);
		expect(expandWouldAdd(graph, map, 'kegel')).toBe(true);
	});

	it('does not offer it when the filters hide everything still missing', () => {
		const map = shown(['mara', 'peter'], ['r3']);
		expect(
			expandWouldAdd(graph, map, 'peter', { edgeKinds: ['relationship'], categories: ['social'] })
		).toBe(false);
	});

	it('does not offer it when everything around the node is drawn already', () => {
		const map = shown(['kegel', 'mara', 'sarah', 'jonas', 'doris'], ['m1', 'm2', 'm3', 'm4']);
		expect(expandWouldAdd(graph, map, 'kegel')).toBe(false);
	});

	it('does not offer it on somebody with no links at all', () => {
		const lonely: GraphModel = {
			nodes: [...familyNodes, { id: 'zoe', kind: 'person', label: 'Zoe' }],
			edges: familyEdges
		};
		expect(expandWouldAdd(lonely, { nodes: lonely.nodes, edges: [] }, 'zoe')).toBe(false);
	});
});
