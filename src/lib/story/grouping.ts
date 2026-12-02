import type { StoryItemView } from './item';

/** The items of one day, in the order the story hands them over. */
export interface StoryDay {
	day: string;
	items: StoryItemView[];
}

/** Consecutive, not keyed: re-keying by day would let a broken order file an item under the wrong heading. */
export function groupStoryByDay(items: StoryItemView[]): StoryDay[] {
	const days: StoryDay[] = [];
	for (const item of items) {
		const current = days.at(-1);
		if (current === undefined || current.day !== item.day) {
			days.push({ day: item.day, items: [item] });
		} else {
			current.items.push(item);
		}
	}
	return days;
}
