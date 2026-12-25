import { describe, expect, it } from 'bun:test';
import { slotElements, toCytoscapeElements } from './elements';
import { avatarAccent } from '../../people/avatar';
import { groupByRole } from '../model/role-groups';
import type { GraphModel } from '../model/types';
import { MIN_NODE_DIAMETER, nodeDiameter, SHELF_NODE_DIAMETER } from '../layout/legibility';

const model: GraphModel = {
	nodes: [
		{ id: 'mara', kind: 'person', label: 'Mara' },
		{ id: 'walter', kind: 'person', label: 'Walter', deceased: true, avatarPhotoId: 'photo-w' },
		{ id: 'kegel', kind: 'circle', label: 'Kegelclub' }
	],
	edges: [
		{
			id: 'r1',
			source: 'mara',
			target: 'walter',
			kind: 'relationship',
			category: 'family',
			directed: true
		},
		{ id: 'm1', source: 'kegel', target: 'mara', kind: 'membership' },
		{ id: 'dangling', source: 'mara', target: 'ghost', kind: 'relationship', category: 'social' }
	]
};

describe('toCytoscapeElements', () => {
	const els = toCytoscapeElements(model, { centerId: 'mara' });
	const node = (id: string) => els.find((e) => e.group === 'nodes' && e.data.id === id);
	const edge = (id: string) => els.find((e) => e.group === 'edges' && e.data.id === id);

	it('marks the centre and classes people vs circles', () => {
		expect(node('mara')?.classes).toContain('center');
		expect(node('mara')?.classes).toContain('person');
		expect(node('kegel')?.classes).toContain('circle');
	});

	it('flags deceased and gives circles the lavender accent', () => {
		expect(node('walter')?.classes).toContain('deceased');
		expect(node('kegel')?.data.accent).toBe('lavender');
	});

	it('gives a person the same accent as their avatar everywhere else', () => {
		expect(node('mara')?.data.accent).toBe(avatarAccent('mara'));
	});

	it('carries each person’s initials, as the avatar writes them', () => {
		const named = toCytoscapeElements(
			{
				nodes: [
					{ id: 'a', kind: 'person', label: 'Eva Maria Roth' },
					{ id: 'b', kind: 'person', label: 'Mara' }
				],
				edges: []
			},
			{}
		);
		const initialsOf = (id: string) => named.find((e) => e.data.id === id)?.data.initials;
		expect(initialsOf('a')).toBe('ER');
		expect(initialsOf('b')).toBe('MA');
	});

	it('hands a person with a photo its thumbnail, and one without nothing to draw', () => {
		expect(node('walter')?.classes).toContain('has-photo');
		expect(node('walter')?.data.photo).toBe('/media/photo-w?thumb');
		expect(node('mara')?.classes).not.toContain('has-photo');
		expect(node('mara')?.data.photo).toBeUndefined();
	});

	it('carries each person’s role as the caller words it, and an empty one otherwise', () => {
		const roles = new Map([['walter', 'Grandfather']]);
		const named = toCytoscapeElements(model, { centerId: 'mara', roleOf: (id) => roles.get(id) });
		const data = (id: string) => named.find((e) => e.data.id === id)?.data;

		expect(data('walter')?.role).toBe('Grandfather');
		expect(data('mara')?.role).toBe('');
		expect(node('walter')?.data.role).toBe('');
	});

	it('encodes edge kind, category, and direction', () => {
		expect(edge('r1')?.data).toMatchObject({
			kind: 'relationship',
			category: 'family',
			directed: 1
		});
		expect(edge('m1')?.data).toMatchObject({ kind: 'membership', directed: 0 });
	});

	it('classes a former link so it is drawn muted, and leaves a current one plain', () => {
		const withEx: GraphModel = {
			nodes: model.nodes,
			edges: [
				{ id: 'ex', source: 'mara', target: 'walter', kind: 'relationship', former: true },
				{ id: 'now', source: 'mara', target: 'walter', kind: 'relationship' }
			]
		};
		const out = toCytoscapeElements(withEx);
		const of = (id: string) => out.find((e) => e.data.id === id);
		expect(of('ex')?.classes.split(' ')).toContain('former');
		expect(of('now')?.classes.split(' ')).not.toContain('former');
	});

	it('carries a parent link’s kind for its stroke, and none for a biological one', () => {
		const kinds: GraphModel = {
			nodes: model.nodes,
			edges: [
				{
					id: 'adopted',
					source: 'mara',
					target: 'walter',
					kind: 'relationship',
					parentKind: 'adoptive'
				},
				{ id: 'born', source: 'mara', target: 'walter', kind: 'relationship' }
			]
		};
		const out = toCytoscapeElements(kinds);
		const of = (id: string) => out.find((e) => e.data.id === id);
		expect(of('adopted')?.data.parentKind).toBe('adoptive');
		expect(of('born')?.data.parentKind).toBeUndefined();
	});

	it('drops edges whose endpoint is not a present node', () => {
		expect(edge('dangling')).toBeUndefined();
	});

	it('computes node degree from drawn edges only', () => {
		// mara touches r1 and m1 (dangling is dropped) → degree 2
		expect(node('mara')?.data.degree).toBe(2);
		expect(node('kegel')?.data.degree).toBe(1);
	});

	it('sizes each node by its degree on the shared scale', () => {
		expect(node('mara')?.data.size).toBe(nodeDiameter(2));
		expect(node('kegel')?.data.size).toBe(nodeDiameter(1));
	});

	it('draws somebody on the shelf outside the family smaller than anybody in it', () => {
		const shelved = toCytoscapeElements(model, { shelved: new Set(['mara']) });
		const size = (id: string) => shelved.find((e) => e.data.id === id)?.data.size;

		expect(size('mara')).toBe(SHELF_NODE_DIAMETER);
		expect(SHELF_NODE_DIAMETER).toBeLessThan(MIN_NODE_DIAMETER);
		expect(size('kegel')).toBe(nodeDiameter(1));
	});

	it('says how many more a node would bring in, and nothing for one with none', () => {
		const counted = toCytoscapeElements(model, { hiddenNeighbours: new Map([['walter', 4]]) });
		const of = (id: string) => counted.find((e) => e.group === 'nodes' && e.data.id === id);

		expect(of('walter')?.data.more).toBe(4);
		expect(of('walter')?.classes).toContain('has-more');
		expect(of('mara')?.data.more).toBe(0);
		expect(of('mara')?.classes).not.toContain('has-more');
	});
});

describe('toCytoscapeElements with the circles grouped by role', () => {
	const club: GraphModel = {
		nodes: [
			{ id: 'swim', kind: 'circle', label: 'Swim club' },
			{ id: 'lena', kind: 'person', label: 'Lena' },
			{ id: 'juri', kind: 'person', label: 'Juri' },
			{ id: 'andy', kind: 'person', label: 'Andy' }
		],
		edges: [
			{ id: 'm-lena', source: 'swim', target: 'lena', kind: 'membership', label: 'Child' },
			{ id: 'm-juri', source: 'swim', target: 'juri', kind: 'membership', label: 'Child' },
			{ id: 'father', source: 'andy', target: 'lena', kind: 'relationship', category: 'family' }
		]
	};
	const grouping = groupByRole(club, { innerLinks: true });
	const els = toCytoscapeElements(club, {
		grouping: {
			grouping,
			groupLabel: (g) => `${g.role} · ${g.memberIds.length}`,
			bundleLabel: (b) => `${b.edgeIds.length} links`
		}
	});
	const byId = (id: string) => els.find((e) => e.data.id === id);
	const group = grouping.groups[0];

	it('draws each group as a frame its members stand in', () => {
		expect(byId(group.id)).toMatchObject({
			group: 'nodes',
			classes: 'role-group',
			data: { label: 'Child · 2', kind: 'group' }
		});
		expect(byId('lena')?.data.parent).toBe(group.id);
		expect(byId('andy')?.data.parent).toBeUndefined();
	});

	it('draws the line standing in for others, named with what it carries', () => {
		const bundle = grouping.bundles[0];

		expect(byId(bundle.id)).toMatchObject({
			group: 'edges',
			classes: 'bundle',
			data: { source: 'swim', target: group.id, kind: 'membership', label: '2 links', count: 2 }
		});
	});

	it('tucks away the lines a bundle stands for, and leaves the rest', () => {
		expect(byId('m-lena')?.classes).toContain('tucked');
		expect(byId('father')?.classes).not.toContain('tucked');
	});
});

describe('slotElements', () => {
	const elements = slotElements(
		[
			{ id: 'slot:parent-of:lena', childId: 'lena' },
			{ id: 'slot:parent-of:peter', childId: 'peter', besideParentId: 'georg' }
		],
		(slot) => `Add a parent of ${slot.childId}`
	);
	const byId = (id: string) => elements.find((e) => e.data.id === id);

	it('draws each slot as a plus that says what tapping it adds', () => {
		const slot = byId('slot:parent-of:lena');

		expect(slot?.classes).toBe('slot');
		expect(slot?.data.label).toBe('+');
		expect(slot?.data.name).toBe('Add a parent of lena');
	});

	it('draws a slot smaller than anybody, tied by one dashed line down to its child', () => {
		expect(byId('slot:parent-of:lena')?.data.size).toBeLessThan(MIN_NODE_DIAMETER);
		expect(byId('slot:parent-of:lena:line')?.data).toMatchObject({
			source: 'slot:parent-of:lena',
			target: 'lena'
		});
		expect(byId('slot:parent-of:peter:line')?.data.target).toBe('peter');
		expect(elements.some((e) => String(e.data.id).endsWith(':bar'))).toBe(false);
		expect(elements.filter((e) => e.group === 'edges').every((e) => e.classes === 'slot')).toBe(
			true
		);
	});

	it('words an aunt or uncle over a group of cousins, with no line down to anybody', () => {
		const worded = slotElements(
			[{ id: 'slot:aunt-uncle-of:sia', childId: 'lacky', relatives: ['lacky', 'hoat'] }],
			() => 'Add an aunt or uncle',
			(slot) => (slot.relatives ? '+ Aunt/uncle?' : '+')
		);

		expect(worded).toHaveLength(1);
		expect(worded[0]?.classes).toBe('slot slot-worded');
		expect(worded[0]?.data.label).toBe('+ Aunt/uncle?');
	});
});

describe('toCytoscapeElements and a death', () => {
	const dead: GraphModel = {
		nodes: [
			{ id: 'me', kind: 'person', label: 'Anna Berg' },
			{ id: 'karl', kind: 'person', label: 'Karl Berg', deceased: true }
		],
		edges: [{ id: 'w', source: 'me', target: 'karl', kind: 'relationship', widowed: true }]
	};
	const data = (els: ReturnType<typeof toCytoscapeElements>, id: string) =>
		els.find((e) => e.data.id === id)?.data;

	it('writes a dagger after the dead person’s name alone, and leaves the initials', () => {
		const els = toCytoscapeElements(dead);
		expect(data(els, 'karl')?.label).toBe('Karl Berg\u00a0†');
		expect(data(els, 'karl')?.initials).toBe('KB');
		expect(data(els, 'me')?.label).toBe('Anna Berg');
	});

	it('writes no dagger where the caller asks for plain names', () => {
		const els = toCytoscapeElements(dead, { plainNames: true });
		expect(data(els, 'karl')?.label).toBe('Karl Berg');
	});

	it('draws a widowed tie as a current one', () => {
		const line = toCytoscapeElements(dead).find((e) => e.data.id === 'w');
		expect(line?.classes).toBe('');
	});
});
