import { describe, expect, it } from 'bun:test';
import type { KinshipGraph } from '#lib/kinship/kinship.js';
import { deriveKinship } from '#lib/kinship/kinship.js';
import { isDerivable, isRefusedByRules } from './suppressions';
import { buildView } from './view';

// Tested apart from the rules: over-firing `isDerivable` hides offers, under-firing stores what is derived, with no undo but deleting the link.

const p = (id: string, displayName = id) => ({ id, displayName, gender: null });

function graph(over: Partial<KinshipGraph> = {}): KinshipGraph {
	return {
		people: [
			p('bettina', 'Bettina'),
			p('kurt', 'Kurt'),
			p('hans', 'Hans'),
			p('lisa', 'Lisa'),
			p('lio', 'Lio')
		],
		parentEdges: [],
		siblingEdges: [],
		partnerEdges: [],
		storedPairs: [],
		...over
	};
}

describe('isDerivable', () => {
	it('is true for a sibling pair derivation already calls siblings', () => {
		// Hans and Lisa share both parents, so the kinship engine names them siblings.
		const g = graph({
			parentEdges: [
				{ parentId: 'bettina', childId: 'hans' },
				{ parentId: 'bettina', childId: 'lisa' }
			]
		});
		const view = buildView(g);
		expect(deriveKinship(g, 'hans').map((k) => [k.personId, k.term])).toContainEqual([
			'lisa',
			'sibling'
		]);
		expect(isDerivable(view, 'sibling', 'lisa', 'hans')).toBe(true);
	});

	it('is true for a half-sibling pair — the coarser link would bury the finer name', () => {
		const g = graph({
			parentEdges: [
				{ parentId: 'bettina', childId: 'hans' },
				{ parentId: 'kurt', childId: 'hans' },
				{ parentId: 'bettina', childId: 'lio' },
				{ parentId: 'lisa', childId: 'lio' }
			]
		});
		const view = buildView(g);
		expect(deriveKinship(g, 'hans').map((k) => [k.personId, k.term])).toContainEqual([
			'lio',
			'half-sibling'
		]);
		expect(isDerivable(view, 'sibling', 'lio', 'hans')).toBe(true);
	});

	// Comparing pairs would silence a parent offer on a step-parent pair forever; comparing relations keeps it.
	it('is false for a parent offer on a pair derivation only calls step-parent', () => {
		const g = graph({
			parentEdges: [{ parentId: 'bettina', childId: 'hans' }],
			partnerEdges: [{ a: 'bettina', b: 'kurt' }]
		});
		const view = buildView(g);
		expect(deriveKinship(g, 'hans').map((k) => [k.personId, k.term])).toContainEqual([
			'kurt',
			'step-parent'
		]);
		expect(isDerivable(view, 'parent', 'kurt', 'hans')).toBe(false);
	});

	it('is false for a sibling offer on a pair derivation only calls step-siblings', () => {
		const g = graph({
			parentEdges: [
				{ parentId: 'bettina', childId: 'hans' },
				{ parentId: 'kurt', childId: 'lisa' }
			],
			partnerEdges: [{ a: 'bettina', b: 'kurt' }]
		});
		const view = buildView(g);
		expect(deriveKinship(g, 'hans').map((k) => [k.personId, k.term])).toContainEqual([
			'lisa',
			'step-sibling'
		]);
		expect(isDerivable(view, 'sibling', 'lisa', 'hans')).toBe(false);
	});

	it('is false for a pair derivation says nothing about', () => {
		const view = buildView(graph({ parentEdges: [{ parentId: 'bettina', childId: 'hans' }] }));
		expect(isDerivable(view, 'parent', 'kurt', 'lisa')).toBe(false);
		expect(isDerivable(view, 'sibling', 'kurt', 'lisa')).toBe(false);
	});

	// Holds that no derived term means parent, so adding one cannot silence parent offers.
	it('is false for a parent offer on a pair that is already an entered parent link', () => {
		const view = buildView(graph({ parentEdges: [{ parentId: 'bettina', childId: 'hans' }] }));
		expect(isDerivable(view, 'parent', 'bettina', 'hans')).toBe(false);
	});
});

// Suppression 5: a claim the write would refuse (the parent cap) is worse than one never made.
describe('isRefusedByRules', () => {
	const twoParents = () =>
		buildView(
			graph({
				parentEdges: [
					{ parentId: 'bettina', childId: 'lio' },
					{ parentId: 'kurt', childId: 'lio' }
				]
			}),
			[]
		);

	it('refuses a parent for a child who already has two', () => {
		expect(isRefusedByRules(twoParents(), 'parent', 'hans', 'lio')).toBe(true);
	});

	it('allows the second parent — the cap is two, not one', () => {
		const oneParent = buildView(
			graph({ parentEdges: [{ parentId: 'bettina', childId: 'lio' }] }),
			[]
		);
		expect(isRefusedByRules(oneParent, 'parent', 'kurt', 'lio')).toBe(false);
	});

	it('says nothing about a sibling claim — no rule caps those', () => {
		expect(isRefusedByRules(twoParents(), 'sibling', 'hans', 'lio')).toBe(false);
	});

	it('counts the child named by the claim, not the parent', () => {
		// Bettina is a parent twice over; that is her business, and says nothing about Hans.
		const view = buildView(
			graph({
				parentEdges: [
					{ parentId: 'bettina', childId: 'lio' },
					{ parentId: 'bettina', childId: 'lisa' }
				]
			}),
			[]
		);
		expect(isRefusedByRules(view, 'parent', 'hans', 'lisa')).toBe(false);
	});
});
