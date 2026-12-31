import type { Band } from './menu';

// Where the `@` and `#` lists stand beside the caret (docs/dev/05 §5.7); the measuring is `components/ui/caret.ts`.

/** The widest a list gets, in pixels. */
const LIST_WIDTH = 320;

/** The list starts at the caret, moved left where it would pass the field's end. In CSS, where 100% is the field, so it holds before a resize is heard of. */
export function listBesideCaret(caretLeft: number): { left: string; width: string } {
	const width = `min(${LIST_WIDTH}px, 100%)`;
	return { left: `clamp(0px, ${caretLeft}px, 100% - ${width})`, width };
}

/** How far to scroll so the caret's line stands `gap` inside `clear`; negative scrolls up. */
export function scrollToClear(caret: Band, clear: Band, gap: number): number {
	const below = caret.bottom + gap - clear.bottom;
	if (below > 0) return below;
	return Math.min(0, caret.top - gap - clear.top);
}
