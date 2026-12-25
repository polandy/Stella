import { describe, expect, it } from 'bun:test';
import { rolesTowards } from './tree-roles';
import type { GraphEdge, GraphModel, GraphNode } from './types';

const person = (id: string, wording?: GraphNode['wording']): GraphNode => ({
	id,
	kind: 'person',
	label: id,
	...(wording ? { wording } : {})
});

const tie = (
	source: string,
	target: string,
	typeKey: string,
	category: GraphEdge['category'] = 'family'
): GraphEdge => ({
	id: `${source}-${typeKey}-${target}`,
	source,
	target,
	kind: 'relationship',
	category,
	typeKey,
	label: typeKey
});

const kin = (
	source: string,
	target: string,
	term: NonNullable<GraphEdge['kin']>['term'],
	variant: NonNullable<GraphEdge['kin']>['variant']
): GraphEdge => ({
	id: `kin:${source}:${target}`,
	source,
	target,
	kind: 'kinship',
	kin: { term, variant },
	derived: true
});

describe('rolesTowards', () => {
	it('names an entered tie from its far end: the parent of the centre is a parent', () => {
		const graph: GraphModel = {
			nodes: [person('lena'), person('markus', 'male'), person('mia', 'female')],
			edges: [tie('markus', 'lena', 'parent_child'), tie('lena', 'mia', 'parent_child')]
		};

		const roles = rolesTowards(graph, 'lena');

		expect(roles.get('markus')).toEqual({ term: 'parent', variant: 'male' });
		expect(roles.get('mia')).toEqual({ term: 'child', variant: 'female' });
	});

	it('takes a worked-out relative’s term as it stands when the relative is its source', () => {
		const graph: GraphModel = {
			nodes: [person('lena'), person('otto', 'male')],
			edges: [kin('otto', 'lena', 'grandparent', 'male')]
		};

		expect(rolesTowards(graph, 'lena').get('otto')).toEqual({
			term: 'grandparent',
			variant: 'male'
		});
	});

	it('reads a worked-out line from the other end, worded by the relative’s own gender', () => {
		// Drawn from Otto's side; seen from Lena he is her grandfather, in his wording, not hers.
		const graph: GraphModel = {
			nodes: [person('lena'), person('otto', 'male')],
			edges: [kin('lena', 'otto', 'grandchild', 'female')]
		};

		expect(rolesTowards(graph, 'lena').get('otto')).toEqual({
			term: 'grandparent',
			variant: 'male'
		});
	});

	it('says nothing gendered for somebody whose gender is not on record', () => {
		const graph: GraphModel = {
			nodes: [person('lena'), person('sam')],
			edges: [tie('lena', 'sam', 'sibling')]
		};

		expect(rolesTowards(graph, 'lena').get('sam')).toEqual({
			term: 'sibling',
			variant: 'neutral'
		});
	});

	it('prefers a family tie over another tie to the same person', () => {
		const graph: GraphModel = {
			nodes: [person('lena'), person('jan', 'male')],
			edges: [
				tie('lena', 'jan', 'colleague', 'professional'),
				tie('lena', 'jan', 'cousin', 'family')
			]
		};

		expect(rolesTowards(graph, 'lena').get('jan')?.term).toBe('cousin');
	});

	it('marks the role a former tie gives, and lets a current tie name the person first', () => {
		const ex = { ...tie('lena', 'jan', 'spouse', 'romantic'), former: true as const };
		const alone: GraphModel = { nodes: [person('lena'), person('jan', 'male')], edges: [ex] };
		expect(rolesTowards(alone, 'lena').get('jan')).toEqual({
			term: 'spouse',
			variant: 'male',
			former: true
		});

		const stillColleagues: GraphModel = {
			...alone,
			edges: [ex, tie('lena', 'jan', 'colleague', 'professional')]
		};
		expect(rolesTowards(stillColleagues, 'lena').get('jan')).toEqual({
			term: 'colleague',
			variant: 'male'
		});
	});

	it('gives no role to somebody tied to the centre only through others, nor to a circle', () => {
		const graph: GraphModel = {
			nodes: [
				person('lena'),
				person('markus'),
				person('eva'),
				{ id: 'ski', kind: 'circle', label: 'Ski' }
			],
			edges: [
				tie('markus', 'lena', 'parent_child'),
				tie('markus', 'eva', 'colleague', 'professional'),
				{ id: 'm', source: 'ski', target: 'lena', kind: 'membership' }
			]
		};

		const roles = rolesTowards(graph, 'lena');

		expect(roles.get('markus')?.term).toBe('parent');
		expect(roles.has('eva')).toBe(false);
		expect(roles.has('ski')).toBe(false);
		expect(roles.has('lena')).toBe(false);
	});

	it('names no role for a type the household made up, which has no noun to say', () => {
		const graph: GraphModel = {
			nodes: [person('lena'), person('gerd')],
			edges: [
				tie('gerd', 'lena', 'godparent_of', 'social'),
				tie('gerd', 'lena', 'friend', 'social')
			]
		};

		expect(rolesTowards(graph, 'lena').get('gerd')?.term).toBe('friend');
	});
});

describe('a widowed partnership', () => {
	const late: GraphEdge = { ...tie('me', 'karl', 'spouse', 'romantic'), widowed: true };
	const model: GraphModel = { nodes: [person('me'), person('karl', 'male')], edges: [late] };

	it('marks the role widowed', () => {
		expect(rolesTowards(model, 'me').get('karl')).toEqual({
			term: 'spouse',
			variant: 'male',
			widowed: true
		});
	});

	it('ranks like a current tie, so it outranks an ended one to the same person', () => {
		const ex: GraphEdge = { ...tie('me', 'karl', 'partner', 'romantic'), former: true };

		const role = rolesTowards({ ...model, edges: [ex, late] }, 'me').get('karl');

		expect(role?.term).toBe('spouse');
	});
});
