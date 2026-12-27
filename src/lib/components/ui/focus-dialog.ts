// The decisions of `FocusDialog.svelte` (docs/dev/05 §5.7), apart from the browser.

/** As much of an `HTMLDialogElement` as moving it between its place and the full window needs. */
export interface FocusDialogElement {
	readonly open: boolean;
	matches(selector: ':modal'): boolean;
	show(): void;
	showModal(): void;
	close(): void;
}

/** Shows the dialog in its place or over the full window; true when that changed something. */
export function showFull(dialog: FocusDialogElement, isFull: boolean): boolean {
	if (dialog.open && dialog.matches(':modal') === isFull) return false;
	// An open dialog refuses to change its kind.
	if (dialog.open) dialog.close();
	if (isFull) dialog.showModal();
	else dialog.show();
	return true;
}

type Press = Pick<
	KeyboardEvent,
	'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'defaultPrevented' | 'isComposing'
>;

/** What a key does to the full window; Escape is a list's or menu's first, which prevents it. */
export function focusKey(press: Press, isFull: boolean): 'switch' | 'leave' | null {
	if (press.isComposing) return null;
	if (press.key === 'Enter' && press.shiftKey && (press.ctrlKey || press.metaKey)) return 'switch';
	if (press.key === 'Escape' && isFull && !press.defaultPrevented) return 'leave';
	return null;
}

/** Where the full window stands: above an on-screen keyboard, and unmoved while the page is pinched larger. */
export function windowFit(
	view: Pick<VisualViewport, 'offsetTop' | 'height' | 'scale'> | null,
	innerHeight: number
): { top: number; height: number } {
	if (!view) return { top: 0, height: innerHeight };
	return {
		top: view.scale > 1 ? 0 : view.offsetTop,
		height: view.height * Math.max(1, view.scale)
	};
}
