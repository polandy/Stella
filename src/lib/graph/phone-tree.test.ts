import { describe, expect, it } from 'bun:test';
import { familyEdges, familyNodes } from './model/fixtures';
import type { GraphEdge, GraphModel } from './model/types';
import { NODE_RADIUS, phoneTree, SLOT_WIDTH, TREE_WIDTH } from './phone-tree';
import {
	graph,
	line,
	linksOf,
	parent,
	partner,
	person,
	rowOf,
	linesOf,
	treeOf
} from './phone-tree-testing';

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
// The fixture's lines carry no type key; without one they are nobody's parent or partner here.
const typed = (edge: GraphEdge): GraphEdge => {
	if (edge.category === 'romantic') return { ...edge, typeKey: 'partner' };
	return edge.category === 'family' ? { ...edge, typeKey: 'parent_child' } : edge;
};
const fixtureFamily: GraphModel = { nodes: familyNodes, edges: familyEdges.map(typed) };

describe('phoneTree', () => {
	it('a person alone is one node in the middle and nothing else', () => {
		expect(phoneTree(graph([], [person('me')]), 'me')).toEqual({
			width: 320,
			height: 122,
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
			['me', 'own', 120, 156],
			['pat', 'own', 200, 156],
			['kid', 'children', 160, 272]
		]);
		expect(tree.height).toBe(354);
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
		expect(five.height - four.height).toBe(116);
		expect(five.nodes.at(-1)).toMatchObject({ id: 'kid05', row: 'children', x: 160 });
	});

	it('twelve children give three lines', () => {
		const tree = treeOf(twelveChildren);

		expect(linesOf(tree).slice(1)).toEqual([
			numbered(12).slice(0, 4),
			numbered(12).slice(4, 8),
			numbered(12).slice(8)
		]);
		expect(tree.height).toBe(40 + 3 * 116 + 82);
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
			['fixture family', fixtureFamily, 'mara', 5]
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

	it('the result is the same for shuffled input', () => {
		const mixed = graph(
			['zoe', 'mia', 'abe'].map((id) => parent('me', id)),
			[person('zoe', { born: 2010 }), person('abe', { born: 2015 }), person('mia')]
		);
		const tiedTwice = graph([
			line('me', 'pat', 'spouse'),
			partner('me', 'pat'),
			line('me', 'fred', 'friend', { category: 'social' }),
			line('me', 'fred', 'colleague', { category: 'social' })
		]);
		for (const model of [household, exes, manySiblings, sevenParents, mixed, tiedTwice]) {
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

describe('phoneTree and a death', () => {
	const dead = (id: string, label = id) => person(id, { label, deceased: true });
	const nameOfNode = (model: GraphModel, id: string) =>
		treeOf(model).nodes.find((n) => n.id === id)?.name;

	it('writes a dagger after the name, and keeps the full name plain', () => {
		const model = graph([partner('me', 'karl', { widowed: true })], [dead('karl', 'Karl')]);

		const karl = treeOf(model).nodes.find((n) => n.id === 'karl');

		expect(karl?.name).toBe('Karl\u00a0†');
		expect(karl?.fullName).toBe('Karl');
		expect(karl?.deceased).toBe(true);
	});

	it('cuts a long name shorter, so that the dagger still fits', () => {
		const model = graph([partner('me', 'x', { widowed: true })], [dead('x', 'Bartholomäus')]);

		expect(nameOfNode(model, 'x')).toBe('Bartho…\u00a0†');
	});

	it('draws a widowed partnership like a current one', () => {
		const model = graph([partner('me', 'karl', { widowed: true })], [dead('karl')]);

		expect(linksOf(treeOf(model))).toEqual(['partner me karl']);
		expect(treeOf(model).nodes.find((n) => n.id === 'karl')?.role?.widowed).toBe(true);
	});

	it('takes a current partner before a late one, and the late one before a former one', () => {
		const model = graph(
			[
				partner('me', 'ada', { former: true }),
				partner('me', 'ben', { widowed: true }),
				partner('me', 'cy'),
				parent('gran', 'cy'),
				parent('other', 'ben')
			],
			[dead('ben')]
		);
		const tree = treeOf(model);

		expect(linesOf(tree)[1]).toEqual(['me', 'cy', 'ben', 'ada']);
		expect(rowOf(tree, 'parents')).toEqual(['gran']);
	});

	it('marks a dead person listed outside the family', () => {
		const model = graph([line('me', 'ole', 'friend')], [dead('ole')]);

		expect(treeOf(model).outside).toMatchObject([{ id: 'ole', deceased: true }]);
	});
});
