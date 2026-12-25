import { describe, expect, it } from 'bun:test';
import { NO_FILTER } from './filter';
import { filterPill, withoutNarrowed } from './filter-pill';

// The pill must say whether and how the stream is narrowed, so a narrowed stream never passes for a quiet household.

describe('filterPill', () => {
	it('stays plain and counts nothing for the whole stream', () => {
		expect(filterPill(NO_FILTER)).toEqual({ count: 0, highlighted: false, narrowedTo: [] });
	});

	it('counts one for a kind and names it', () => {
		expect(filterPill({ kind: 'moment', memberId: null, tags: [] })).toEqual({
			count: 1,
			highlighted: true,
			narrowedTo: [{ axis: 'kind', kind: 'moment' }]
		});
	});

	it('counts one for a member and names them', () => {
		expect(filterPill({ kind: null, memberId: 'u2', tags: [] })).toEqual({
			count: 1,
			highlighted: true,
			narrowedTo: [{ axis: 'member', memberId: 'u2' }]
		});
	});

	it('counts both axes, the kind first as the sheet lists it', () => {
		const pill = filterPill({ kind: 'interaction', memberId: 'u1', tags: [] });

		expect(pill.count).toBe(2);
		expect(pill.highlighted).toBe(true);
		expect(pill.narrowedTo).toEqual([
			{ axis: 'kind', kind: 'interaction' },
			{ axis: 'member', memberId: 'u1' }
		]);
	});

	it('counts each chosen tag, after the moments and the member, in the order chosen', () => {
		const pill = filterPill({ kind: 'moment', memberId: null, tags: ['walk', 'lake'] });

		expect(pill.count).toBe(3);
		expect(pill.narrowedTo).toEqual([
			{ axis: 'kind', kind: 'moment' },
			{ axis: 'tag', tag: 'walk' },
			{ axis: 'tag', tag: 'lake' }
		]);
	});

	it('counts a tag on top of the moments it narrows to, after the member', () => {
		const pill = filterPill({ kind: 'moment', memberId: 'u1', tags: ['walk'] });

		expect(pill.count).toBe(3);
		expect(pill.narrowedTo).toEqual([
			{ axis: 'kind', kind: 'moment' },
			{ axis: 'member', memberId: 'u1' },
			{ axis: 'tag', tag: 'walk' }
		]);
	});
});

// The × of a chip beside the pill takes off that one narrowing and nothing else.
describe('withoutNarrowed', () => {
	const all = { kind: 'moment', memberId: 'u1', tags: ['walk', 'lake'] } as const;

	it('takes the member off and keeps kind and tags', () => {
		expect(withoutNarrowed(all, { axis: 'member', memberId: 'u1' })).toEqual({
			kind: 'moment',
			memberId: null,
			tags: ['walk', 'lake']
		});
	});

	it('takes one tag off and keeps the moments and the other tag', () => {
		expect(withoutNarrowed(all, { axis: 'tag', tag: 'walk' })).toEqual({
			kind: 'moment',
			memberId: 'u1',
			tags: ['lake']
		});
	});

	it('takes the kind off together with the tags, which only moments carry', () => {
		expect(withoutNarrowed(all, { axis: 'kind', kind: 'moment' })).toEqual({
			kind: null,
			memberId: 'u1',
			tags: []
		});
	});
});
