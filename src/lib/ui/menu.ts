/** What a Filter button shows: how many kinds are on, and whether the reader narrowed them. */
export interface FilterSummary {
	shown: number;
	total: number;
	/** Differs from what the map opened with, so the button stands out only once the reader changed something. */
	narrowed: boolean;
	/** Whether the *Former links* switch takes those lines off the map, which the count misses. */
	formerHidden: boolean;
}

/** Summarises `active` against the opening state; *Former links* off narrows too, as it is as easy to forget. */
export function filterSummary(
	active: ReadonlySet<string>,
	all: readonly string[],
	opening: ReadonlySet<string>,
	{ hidesFormer = false }: { hidesFormer?: boolean } = {}
): FilterSummary {
	const shown = all.filter((key) => active.has(key)).length;
	const narrowed = hidesFormer || all.some((key) => active.has(key) !== opening.has(key));
	return { shown, total: all.length, narrowed, formerHidden: hidesFormer };
}

/** Keys that move focus inside an open menu. */
const MOVES = new Set(['ArrowDown', 'ArrowUp', 'Home', 'End']);

/** The item a key moves focus to (`current` -1 when none), wrapping; null for a key that does not move focus. */
export function nextMenuIndex(current: number, count: number, key: string): number | null {
	if (!MOVES.has(key) || count === 0) return null;
	if (key === 'Home') return 0;
	if (key === 'End') return count - 1;
	if (current < 0) return key === 'ArrowDown' ? 0 : count - 1;
	const step = key === 'ArrowDown' ? 1 : -1;
	return (current + step + count) % count;
}

/** A horizontal stretch of the screen, in pixels. */
export interface Span {
	left: number;
	right: number;
}

/** Sideways shift to keep an open menu inside `bounds`; too wide either way, it keeps its start in view. */
export function menuShift(menu: Span, bounds: Span, margin: number): number {
	const pastRight = menu.right - (bounds.right - margin);
	let shift = pastRight > 0 ? -pastRight : 0;
	const pastLeft = bounds.left + margin - (menu.left + shift);
	if (pastLeft > 0) shift += pastLeft;
	return shift;
}

/** A vertical stretch of the screen, in pixels. */
export interface Band {
	top: number;
	bottom: number;
}

/** Opens upward only when it would run past the foot and there is more room above, e.g. the composer's day pill. */
export function menuOpensUpward(pill: Band, height: number, bounds: Band, margin: number): boolean {
	const below = bounds.bottom - margin - pill.bottom;
	const above = pill.top - (bounds.top + margin);
	return height > below && above > below;
}

/** The max height on the side it opens to; taller menus scroll, as the person page's small map would cut them off. */
export function menuMaxHeight(
	pill: Band,
	upward: boolean,
	bounds: Band,
	margin: number,
	gap: number
): number {
	const room = upward
		? pill.top - gap - (bounds.top + margin)
		: bounds.bottom - margin - pill.bottom - gap;
	return Math.max(0, room);
}

/** A tap within `margin` of the edge is a missed item, so it does not close the menu and lose the reader's place. */
export function nearMiss(
	menu: { left: number; top: number; right: number; bottom: number },
	tap: { x: number; y: number },
	margin: number
): boolean {
	return (
		tap.x >= menu.left - margin &&
		tap.x <= menu.right + margin &&
		tap.y >= menu.top - margin &&
		tap.y <= menu.bottom + margin
	);
}
