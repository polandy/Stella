import { describe, expect, it } from 'bun:test';
import { kinshipGraphOf, type KinshipLinkRow } from './graph-of';

const people = [
	{ id: 'anna', displayName: 'Anna' },
	{ id: 'karl', displayName: 'Karl', isDeceased: true, deathDate: '2021-03-03' },
	{ id: 'jonas', displayName: 'Jonas' }
];
const row = (over: Partial<KinshipLinkRow>): KinshipLinkRow => ({
	fromId: 'anna',
	toId: 'karl',
	key: 'spouse',
	status: 'current',
	...over
});

describe('kinshipGraphOf', () => {
	it('marks a partnership with a dead end as widowed, with the day it ended', () => {
		expect(kinshipGraphOf(people, [row({ sinceDate: '1988-06-12' })]).partnerEdges).toEqual([
			{
				a: 'anna',
				b: 'karl',
				former: false,
				sinceDate: '1988-06-12',
				widowed: true,
				endDay: '2021-03-03'
			}
		]);
	});

	it('reads a former tie that ended on the death day as widowed, any other as former', () => {
		const edges = kinshipGraphOf(people, [
			row({ status: 'former', untilDate: '2021-03-03' }),
			row({ status: 'former', untilDate: '2010-01-01' })
		]).partnerEdges;
		expect(edges.map((edge) => [edge.former, edge.widowed ?? false])).toEqual([
			[false, true],
			[true, false]
		]);
	});

	it('says nothing of widowhood between two living people', () => {
		expect(kinshipGraphOf(people, [row({ toId: 'jonas' })]).partnerEdges).toEqual([
			{ a: 'anna', b: 'jonas', former: false, sinceDate: null }
		]);
	});
});
