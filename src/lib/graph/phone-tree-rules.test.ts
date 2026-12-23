import { describe, expect, it } from 'bun:test';
import type { GraphEdge } from './model/types';
import {
	graph,
	line,
	linesOf,
	linksOf,
	parent,
	partner,
	person,
	rowOf,
	treeOf
} from './phone-tree-testing';

const social = (a: string, b: string, typeKey: string) =>
	line(a, b, typeKey, { category: 'social' });
/** A tie as the Monica import stores it: its own romantic type, with a current status. */
const imported = (a: string, b: string, typeKey: string) =>
	line(a, b, typeKey, { category: 'romantic' });
const kinded = (from: string, to: string, parentKind: NonNullable<GraphEdge['parentKind']>) =>
	line(from, to, 'parent_child', { parentKind });
/** Both orders of the same lines. */
const bothWays = (edges: GraphEdge[]) => [graph(edges), graph([...edges].reverse())];

describe('phoneTree, who counts and how', () => {
	it('parents who are ex-spouses are joined by a former line', () => {
		for (const typeKey of ['ex_spouse', 'ex']) {
			const tree = treeOf(
				graph([parent('mum', 'me'), parent('dad', 'me'), imported('dad', 'mum', typeKey)])
			);

			expect(linksOf(tree)).toContain('partner dad mum former');
		}
	});

	it("an imported ex-spouse of the centre is a former partner, whose parents don't stand above", () => {
		const tree = treeOf(
			graph([imported('me', 'alex', 'ex_spouse'), partner('me', 'zoe'), parent('gus', 'alex')])
		);

		expect(rowOf(tree, 'own')).toEqual(['me', 'zoe', 'alex']);
		expect(rowOf(tree, 'parents')).toEqual([]);
		expect(linksOf(tree)).toEqual(['partner me alex former', 'partner me zoe']);
		expect(tree.nodes.find((n) => n.id === 'alex')?.role).toEqual({
			term: 'spouse',
			variant: 'neutral',
			former: true
		});
	});

	it('a spouse or partner is named before the other ties, whatever the order of the lines', () => {
		for (const model of bothWays([partner('me', 'pat'), line('me', 'pat', 'spouse')])) {
			expect(treeOf(model).nodes.find((n) => n.id === 'pat')?.role?.term).toBe('spouse');
		}
		for (const model of bothWays([
			social('me', 'fred', 'colleague'),
			social('me', 'fred', 'friend')
		])) {
			expect(treeOf(model).outside[0]?.role?.term).toBe('friend');
		}
	});

	it('a parent who is also an aunt or a grandparent is named as the parent', () => {
		for (const other of ['aunt_uncle_niece_nephew', 'grandparent_grandchild']) {
			for (const model of bothWays([kinded('ann', 'me', 'adoptive'), line('ann', 'me', other)])) {
				expect(treeOf(model).nodes.find((n) => n.id === 'ann')?.role?.term).toBe('parent');
			}
		}
	});

	it('a sibling who is also a cousin stays in the own row', () => {
		for (const model of bothWays([line('sam', 'me', 'sibling'), line('sam', 'me', 'cousin')])) {
			const tree = treeOf(model);

			expect(rowOf(tree, 'own')).toEqual(['sam', 'me']);
			expect(tree.nodes[0]?.role?.term).toBe('sibling');
		}
	});

	it('a sibling also entered as a half-sibling is named a sibling', () => {
		for (const model of bothWays([
			line('sam', 'me', 'sibling'),
			line('sam', 'me', 'half_sibling')
		])) {
			expect(treeOf(model).nodes[0]?.role?.term).toBe('sibling');
		}
	});

	it("the centre's ex is named a partner, not a spouse", () => {
		const tree = treeOf(graph([imported('me', 'alex', 'ex')]));

		expect(tree.nodes.find((n) => n.id === 'alex')?.role).toEqual({
			term: 'partner',
			variant: 'neutral',
			former: true
		});
	});

	it("a second current partner's parents are not in the parents row", () => {
		const tree = treeOf(
			graph([partner('me', 'amy'), partner('me', 'bea'), parent('al', 'amy'), parent('bo', 'bea')])
		);

		expect(rowOf(tree, 'own')).toEqual(['me', 'amy', 'bea']);
		expect(rowOf(tree, 'parents')).toEqual(['al']);
	});

	it('a partner who is also a sibling stands as the partner', () => {
		const tree = treeOf(graph([partner('me', 'pat'), line('pat', 'me', 'sibling')]));

		expect(rowOf(tree, 'own')).toEqual(['me', 'pat']);
	});

	it("a sibling who is also the partner's parent stands as the sibling", () => {
		const tree = treeOf(
			graph([partner('me', 'pat'), line('sam', 'me', 'sibling'), parent('sam', 'pat')])
		);

		expect(rowOf(tree, 'own')).toEqual(['sam', 'me', 'pat']);
		expect(rowOf(tree, 'parents')).toEqual([]);
	});

	it('two people with the same name stand by their ids, whatever the order of the lines', () => {
		for (const model of bothWays([
			{ ...parent('me', 'sam2'), id: 'a' },
			{ ...parent('me', 'sam1'), id: 'z' }
		])) {
			const named = model.nodes.map((n) => (n.id === 'me' ? n : { ...n, label: 'Sam' }));

			expect(rowOf(treeOf({ ...model, nodes: named }), 'children')).toEqual(['sam1', 'sam2']);
		}
	});

	it("two equal ties outside the fixed order are named by the role's name", () => {
		const ties = [
			{ ...social('me', 'fred', 'neighbor'), id: 'a' },
			{ ...social('me', 'fred', 'acquaintance'), id: 'z' }
		];
		for (const model of bothWays(ties)) {
			expect(treeOf(model).outside[0]?.role?.term).toBe('acquaintance');
		}
	});

	it('step and foster siblings are outside the tree, not in the own row', () => {
		const tree = treeOf(
			graph([
				parent('mum', 'me'),
				kinded('stepdad', 'me', 'step'),
				parent('stepdad', 'stan'),
				kinded('mum', 'sue', 'step'),
				kinded('mum', 'finn', 'foster'),
				kinded('mum', 'ada', 'adoptive')
			])
		);

		expect(rowOf(tree, 'own')).toEqual(['ada', 'me']);
		expect(tree.outside.map((p) => p.id)).toEqual(['finn', 'stan', 'sue']);
	});

	it('a half-sibling stands in the own row', () => {
		const tree = treeOf(graph([line('hal', 'me', 'half_sibling')]));

		expect(rowOf(tree, 'own')).toEqual(['hal', 'me']);
	});

	it("a former partner's parents are not in the parents row", () => {
		const tree = treeOf(
			graph([partner('me', 'alex', { former: true }), parent('gus', 'alex'), parent('mum', 'me')])
		);

		expect(rowOf(tree, 'parents')).toEqual(['mum']);
	});

	it('somebody entered as both parent and child stands as a parent', () => {
		const tree = treeOf(graph([parent('kim', 'me'), parent('me', 'kim')]));

		expect(rowOf(tree, 'parents')).toEqual(['kim']);
		expect(rowOf(tree, 'children')).toEqual([]);
	});

	it('siblings come before further partners on the first line of a wrapped own row', () => {
		const tree = treeOf(
			graph([
				...['ann', 'ben', 'cat'].map((id) => line(id, 'me', 'sibling')),
				partner('me', 'pat'),
				partner('me', 'alex', { former: true })
			])
		);

		expect(linesOf(tree)).toEqual([
			['ben', 'cat', 'me', 'pat'],
			['ann', 'alex']
		]);
	});

	it("any romantic tie joins two parents, the partner's as well as the centre's", () => {
		const tree = treeOf(
			graph([
				parent('mum', 'me'),
				parent('dad', 'me'),
				imported('dad', 'mum', 'dating'),
				partner('me', 'pat'),
				parent('pa', 'pat'),
				parent('ma', 'pat'),
				line('ma', 'pa', 'spouse')
			])
		);

		expect(linksOf(tree)).toContain('partner dad mum');
		expect(linksOf(tree)).toContain('partner ma pa');
	});

	it('a line between two parents, and a parent line, is former only when marked so', () => {
		const tree = treeOf(
			graph([
				line('mum', 'me', 'parent_child', { former: true }),
				parent('dad', 'me'),
				line('dad', 'mum', 'spouse', { former: true })
			])
		);

		expect(linksOf(tree)).toEqual([
			'parent dad me',
			'parent mum me former',
			'partner dad mum former'
		]);
	});

	it('a partner again after a former marriage is a current one', () => {
		const tree = treeOf(
			graph([line('me', 'pat', 'spouse', { former: true }), partner('pat', 'me')])
		);

		expect(linksOf(tree)).toEqual(['partner me pat']);
	});

	it('orders by born year where both have one, otherwise by name', () => {
		const born = (id: string, year?: number) => person(id, year ? { born: year } : {});
		const tree = treeOf(
			graph(
				['ada', 'bea', 'cyn'].map((id) => parent('me', id)),
				[born('ada', 2014), born('bea'), born('cyn', 2010)]
			)
		);

		expect(rowOf(tree, 'children')).toEqual(['cyn', 'bea', 'ada']);
	});

	it('many siblings leave the centre and the current partner on the first own line', () => {
		const model = graph([
			...['ann', 'ben', 'cat', 'dan', 'eve'].map((id) => line(id, 'me', 'sibling')),
			partner('me', 'pat')
		]);

		expect(linesOf(treeOf(model))).toEqual([
			['dan', 'eve', 'me', 'pat'],
			['ann', 'ben', 'cat']
		]);
	});
});
