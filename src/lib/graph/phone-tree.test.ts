import { describe, expect, it } from 'bun:test';
import { familyEdges, familyNodes } from './model/fixtures';
import type { GraphEdge, GraphModel, GraphNode } from './model/types';
import { NODE_RADIUS, phoneTree, SLOT_WIDTH, TREE_WIDTH } from './phone-tree';

const person = (id: string, over: Partial<GraphNode> = {}): GraphNode => ({
	id,
	kind: 'person',
	label: id,
	...over
});

const line = (
	source: string,
	target: string,
	typeKey: string,
	over: Partial<GraphEdge> = {}
): GraphEdge => ({
	id: `${typeKey}:${source}:${target}`,
	source,
	target,
	kind: 'relationship',
	category: typeKey === 'partner' || typeKey === 'spouse' ? 'romantic' : 'family',
	typeKey,
	...over
});

const parent = (from: string, to: string) => line(from, to, 'parent_child');
const partner = (a: string, b: string, over: Partial<GraphEdge> = {}) =>
	line(a, b, 'partner', over);

/** A graph of everybody its lines name, plus whoever is given on their own. */
function graph(edges: GraphEdge[], people: GraphNode[] = []): GraphModel {
	const known = new Map(people.map((n) => [n.id, n]));
	for (const id of edges.flatMap((e) => [e.source, e.target])) {
		if (!known.has(id)) known.set(id, person(id));
	}
	return { nodes: [...known.values()], edges };
}

const numbered = (count: number) =>
	Array.from({ length: count }, (_, i) => `kid${String(i + 1).padStart(2, '0')}`);

const household = graph(
	[
		parent('mum', 'me'),
		parent('dad', 'me'),
		partner('mum', 'dad'),
		partner('me', 'pat'),
		parent('pmum', 'pat'),
		parent('pdad', 'pat'),
		parent('me', 'kid'),
		parent('pat', 'kid'),
		parent('mum', 'sis'),
		parent('dad', 'sis'),
		parent('gran', 'mum'),
		line('me', 'fred', 'friend', { category: 'social' })
	],
	[person('stranger')]
);

const exes = graph([partner('me', 'alex', { former: true }), partner('me', 'zoe')]);
const fiveChildren = graph(numbered(5).map((id) => parent('me', id)));
const twelveChildren = graph(numbered(12).map((id) => parent('me', id)));
const manySiblings = graph([
	...['ann', 'ben', 'cat', 'dan', 'eve'].map((id) => line(id, 'me', 'sibling')),
	partner('me', 'pat')
]);
const sevenParents = graph(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => parent(id, 'me')));
const fixtureFamily: GraphModel = { nodes: familyNodes, edges: familyEdges };

const treeOf = (model: GraphModel, centreId = 'me') => {
	const tree = phoneTree(model, centreId);
	if (!tree) throw new Error(`no tree for ${centreId}`);
	return tree;
};

/** Each line of the tree, top to bottom, as the ids from left to right. */
const linesOf = (tree: ReturnType<typeof treeOf>) =>
	[...new Set(tree.nodes.map((n) => n.y))]
		.sort((a, b) => a - b)
		.map((y) =>
			tree.nodes
				.filter((n) => n.y === y)
				.sort((a, b) => a.x - b.x)
				.map((n) => n.id)
		);

const rowOf = (tree: ReturnType<typeof treeOf>, row: 'parents' | 'own' | 'children') =>
	tree.nodes.filter((n) => n.row === row).map((n) => n.id);

const linksOf = (tree: ReturnType<typeof treeOf>) =>
	tree.links.map((l) => `${l.kind} ${l.from} ${l.to}${l.former ? ' former' : ''}`).sort();

describe('phoneTree', () => {
	it('a person alone is one node in the middle and nothing else', () => {
		expect(phoneTree(graph([], [person('me')]), 'me')).toEqual({
			width: 320,
			height: 104,
			nodes: [
				{
					id: 'me',
					row: 'own',
					x: 160,
					y: 40,
					name: 'me',
					fullName: 'me',
					role: null,
					centre: true,
					avatarPhotoId: null,
					deceased: false
				}
			],
			links: [],
			outside: []
		});
	});

	it('an unknown centre gives null', () => {
		expect(phoneTree(household, 'nobody')).toBeNull();
	});

	it('a circle as centre gives null', () => {
		expect(phoneTree(fixtureFamily, 'kegel')).toBeNull();
	});

	it('parents stand above, children below, the partner beside the centre', () => {
		const tree = treeOf(
			graph(
				[parent('mum', 'me'), partner('me', 'pat'), parent('me', 'kid')],
				[person('mum', { avatarPhotoId: 'photo-1', deceased: true })]
			)
		);

		expect(tree.nodes.map((n) => [n.id, n.row, n.x, n.y])).toEqual([
			['mum', 'parents', 160, 40],
			['me', 'own', 120, 144],
			['pat', 'own', 200, 144],
			['kid', 'children', 160, 248]
		]);
		expect(tree.height).toBe(312);
		expect(tree.nodes[0]).toMatchObject({
			role: { term: 'parent', variant: 'neutral' },
			avatarPhotoId: 'photo-1',
			deceased: true
		});
		expect(linksOf(tree)).toEqual(['parent me kid', 'parent mum me', 'partner me pat']);
	});

	it("the partner's parents join the parents row after the centre's own", () => {
		const tree = treeOf(household);

		expect(rowOf(tree, 'parents')).toEqual(['dad', 'mum', 'pdad', 'pmum']);
		expect(linksOf(tree)).toContain('parent pmum pat');
		expect(linksOf(tree)).toContain('partner dad mum');
		expect(linksOf(tree)).not.toContain('partner pdad pmum');
	});

	it('siblings stand left of the centre, partners right', () => {
		expect(rowOf(treeOf(household), 'own')).toEqual(['sis', 'me', 'pat']);
	});

	it('a former partner comes after the current one and its link is marked former', () => {
		const tree = treeOf(exes);

		expect(rowOf(tree, 'own')).toEqual(['me', 'zoe', 'alex']);
		expect(linksOf(tree)).toEqual(['partner me alex former', 'partner me zoe']);
	});

	it('five children wrap onto a second line and the height grows by one line', () => {
		const four = treeOf(graph(numbered(4).map((id) => parent('me', id))));
		const five = treeOf(fiveChildren);

		expect(linesOf(five)).toEqual([['me'], ['kid01', 'kid02', 'kid03', 'kid04'], ['kid05']]);
		expect(five.height - four.height).toBe(104);
		expect(five.nodes.at(-1)).toMatchObject({ id: 'kid05', row: 'children', x: 160 });
	});

	it('twelve children give three lines', () => {
		const tree = treeOf(twelveChildren);

		expect(linesOf(tree).slice(1)).toEqual([
			numbered(12).slice(0, 4),
			numbered(12).slice(4, 8),
			numbered(12).slice(8)
		]);
		expect(tree.height).toBe(40 + 3 * 104 + 64);
	});

	it('many siblings leave the centre and the current partner on the first own line', () => {
		expect(linesOf(treeOf(manySiblings))).toEqual([
			['dan', 'eve', 'me', 'pat'],
			['ann', 'ben', 'cat']
		]);
	});

	it('no two nodes on a line are closer than a slot and none leaves the box', () => {
		const cases: [string, GraphModel, string, number][] = [
			['alone', graph([], [person('me')]), 'me', 1],
			['household', household, 'me', 8],
			['exes', exes, 'me', 3],
			['five children', fiveChildren, 'me', 6],
			['twelve children', twelveChildren, 'me', 13],
			['many siblings', manySiblings, 'me', 7],
			['seven parents', sevenParents, 'me', 8],
			['fixture family', fixtureFamily, 'mara', 1]
		];
		for (const [name, model, centreId, count] of cases) {
			const { nodes } = treeOf(model, centreId);
			expect([name, nodes.length]).toEqual([name, count]);
			for (const node of nodes) {
				expect(node.x).toBeGreaterThanOrEqual(NODE_RADIUS);
				expect(node.x).toBeLessThanOrEqual(TREE_WIDTH - NODE_RADIUS);
				for (const other of nodes) {
					if (other === node || other.y !== node.y) continue;
					expect(Math.abs(other.x - node.x)).toBeGreaterThanOrEqual(SLOT_WIDTH);
				}
			}
		}
	});

	it('a name longer than nine characters is cut with an ellipsis and the full name is kept', () => {
		const tree = treeOf(
			graph(
				[parent('me', 'a'), parent('me', 'b'), parent('me', 'c')],
				[
					person('a', { label: 'Maximilian Keller', shortName: 'Maximilian' }),
					person('b', { label: 'Charlotte Keller', shortName: 'Charlotte' }),
					person('c', { label: 'Anna Lena Keller' })
				]
			)
		);

		expect(tree.nodes.slice(1).map((n) => [n.name, n.fullName])).toEqual([
			['Anna Len…', 'Anna Lena Keller'],
			['Charlotte', 'Charlotte Keller'],
			['Maximili…', 'Maximilian Keller']
		]);
	});

	it('a grandparent is outside the tree and listed outside with their role', () => {
		const tree = treeOf(
			graph([
				parent('mum', 'me'),
				parent('gran', 'mum'),
				line('gran', 'me', 'grandparent_grandchild')
			])
		);

		expect(tree.nodes.map((n) => n.id)).toEqual(['mum', 'me']);
		expect(tree.outside).toEqual([
			{ id: 'gran', fullName: 'gran', role: { term: 'grandparent', variant: 'neutral' } }
		]);
	});

	it('a friend with a stored line is listed outside, a stranger is not', () => {
		const tree = treeOf(
			graph(
				[
					line('me', 'zed', 'friend', { category: 'social' }),
					line('me', 'amy', 'bandmate', { category: 'other' }),
					{ id: 'm1', source: 'choir', target: 'me', kind: 'membership' }
				],
				[person('stranger'), { id: 'choir', kind: 'circle', label: 'Choir' }]
			)
		);

		expect(tree.outside).toEqual([
			{ id: 'amy', fullName: 'amy', role: null },
			{ id: 'zed', fullName: 'zed', role: { term: 'friend', variant: 'neutral' } }
		]);
	});

	it('a parent link is listed once although both ends are in the tree', () => {
		const tree = treeOf(
			graph([parent('me', 'kid'), line('me', 'kid', 'parent_child', { id: 'again' })])
		);

		expect(linksOf(tree)).toEqual(['parent me kid']);
	});

	it('a worked-out sibling without stored parents still stands in the own row', () => {
		const tree = treeOf(
			graph([
				{
					id: 'k1',
					source: 'sib',
					target: 'me',
					kind: 'kinship',
					derived: true,
					kin: { term: 'sibling', variant: 'female' }
				}
			])
		);

		expect(rowOf(tree, 'own')).toEqual(['sib', 'me']);
		expect(tree.links).toEqual([]);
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

	it('the result is the same for shuffled input', () => {
		const mixed = graph(
			['zoe', 'mia', 'abe'].map((id) => parent('me', id)),
			[person('zoe', { born: 2010 }), person('abe', { born: 2015 }), person('mia')]
		);
		for (const model of [household, exes, manySiblings, sevenParents, mixed]) {
			const reversed = { nodes: [...model.nodes].reverse(), edges: [...model.edges].reverse() };
			const rotated = {
				nodes: [...model.nodes.slice(2), ...model.nodes.slice(0, 2)],
				edges: [...model.edges.slice(2), ...model.edges.slice(0, 2)]
			};

			expect(phoneTree(reversed, 'me')).toEqual(treeOf(model));
			expect(phoneTree(rotated, 'me')).toEqual(treeOf(model));
		}
	});
});
