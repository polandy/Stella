// When the app shell is put back in the window after an on-screen keyboard (docs/dev/05 §5.4).

/** `awaited`: the cursor is in a field and no keyboard is seen; it may be about to come up. */
export type Keyboard = 'gone' | 'awaited' | 'up';

/** What the keyboard is judged by. */
export interface KeyboardSight {
	view: Pick<VisualViewport, 'height' | 'scale'> | null;
	windowHeight: number;
	/** The cursor is in a field. */
	isWriting: boolean;
	/** What the last look found. */
	before: Keyboard;
}

/** Browsers report the visible height in fractions of a pixel. */
const ROUNDING = 1;
/** More than an address bar takes and less than any keyboard does. */
const KEYBOARD_MIN_HEIGHT = 120;

/** `null` while the page is pinched larger, where the view's height tells nothing. */
export function keyboardNow({
	view,
	windowHeight,
	isWriting,
	before
}: KeyboardSight): Keyboard | null {
	if (view && view.scale > 1) return null;
	if (!isWriting) return 'gone';
	if (!view) return 'awaited';
	if (view.height < windowHeight - ROUNDING) return 'up';
	// Safari may scroll to a field before its keyboard shows, so a whole view alone is no proof.
	return before === 'up' ? 'gone' : 'awaited';
}

/** Whether `100dvh` is still what a keyboard left of the window; a smaller gap is an address bar on the move. */
export const isLeftShort = (dynamicHeight: number, windowHeight: number): boolean =>
	windowHeight - dynamicHeight >= KEYBOARD_MIN_HEIGHT;
