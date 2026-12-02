import { neighbourAfterLeaving, type ListedRow } from '../ui/focus-return';

// Where keyboard focus goes once an answered row has left (docs/dev/05 §5.5); `KinSuggestions.svelte` only moves it there.

/** Which of a row's two answers had focus. The same one is focused on the row that follows. */
export type AnswerControl = 'accept' | 'decline';

export type { ListedRow };

/** Where focus is once the row has gone: dropped on the page, still in the leaving row, or put elsewhere by the reader. */
export type FocusNow = 'nowhere' | 'leaving-row' | 'elsewhere';

/** A row's control to focus, or the list's own heading when no row is left to take it. */
export type AnswerFocus = { readonly row: string; readonly control: AnswerControl } | 'heading';

/** The same control of the next standing row, else the nearest above, else the heading; `null` once the reader moved focus elsewhere. */
export function focusAfterAnswer(
	rows: readonly ListedRow[],
	answered: string,
	control: AnswerControl,
	focus: FocusNow
): AnswerFocus | null {
	if (focus === 'elsewhere') return null;
	const next = neighbourAfterLeaving(rows, answered);
	return next ? { row: next, control } : 'heading';
}

/** Owed only for an answer from the button with visible focus (a keyboard); a pointer reader's list must not scroll from under their hand. */
export function owesFocus(focus: { inAnswer: boolean; visible: boolean }): boolean {
	return focus.inAnswer && focus.visible;
}
