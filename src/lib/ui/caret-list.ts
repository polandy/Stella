import type { Band } from './menu';

// Where the `@` and `#` lists stand beside the caret (docs/dev/05 §5.7); the measuring is `components/ui/caret.ts`.

/** The widest a list gets, in pixels. */
const LIST_WIDTH = 320;

/** The list starts at the caret, moved left where it would pass the field's end. */
export function listBesideCaret(
	caretLeft: number,
	fieldWidth: number
): { left: number; width: number } {
	const width = Math.min(LIST_WIDTH, fieldWidth);
	return { left: Math.max(0, Math.min(caretLeft, fieldWidth - width)), width };
}

/** How far to scroll so the caret's line stands `gap` inside `clear`; negative scrolls up. */
export function scrollToClear(caret: Band, clear: Band, gap: number): number {
	const below = caret.bottom + gap - clear.bottom;
	if (below > 0) return below;
	return Math.min(0, caret.top - gap - clear.top);
}
