import { describe, expect, it } from 'bun:test';
import { groupStoryByDay } from './grouping';
import type { StoryItemView } from './item';

// A page appended after "Show earlier" must extend the last day rather than repeat its heading.

const item = (id: string, day: string): StoryItemView => ({
	kind: 'interaction',
	id,
	day,
	recordedAt: 1,
	author: { self: true },
	visibility: 'shared',
	mine: true,
	removable: true,
	editable: true,
	interactionKind: 'call',
	title: null,
	description: null,
	participants: []
});

describe('groupStoryByDay', () => {
	it('gives each day one heading, in the order the items arrive', () => {
		const groups = groupStoryByDay([
			item('a', '2026-08-05'),
			item('b', '2026-08-05'),
			item('c', '2026-08-03')
		]);

		expect(groups.map((g) => g.day)).toEqual(['2026-08-05', '2026-08-03']);
		expect(groups[0]!.items.map((i) => i.id)).toEqual(['a', 'b']);
		expect(groups[1]!.items.map((i) => i.id)).toEqual(['c']);
	});

	it('keeps a day that comes back later apart, rather than merging it into the earlier one', () => {
		// Only reachable if the order breaks; reordering silently would file an item under the wrong heading.
		const groups = groupStoryByDay([
			item('a', '2026-08-05'),
			item('b', '2026-08-03'),
			item('c', '2026-08-05')
		]);

		expect(groups.map((g) => g.day)).toEqual(['2026-08-05', '2026-08-03', '2026-08-05']);
	});

	it('has nothing to group for an empty story', () => {
		expect(groupStoryByDay([])).toEqual([]);
	});
});
