import { cubicOut } from 'svelte/easing';
import { placeAfter, scrollingAncestor } from './keep-place';

// An answered row fades as it closes, and each frame gives the lost height back to the scroll offset so the rows below hold still (docs/dev/04 ADR-012).

/** How long the row takes to go. Measured against the alternatives, not chosen by feel. */
export const LEAVE_MS = 200;

/** Fading finishes well before the height does, so the eye reads *gone* first. */
const FADE_SHARE = 0.45;

/** What the transition needs from a row, so its arithmetic can be checked without a browser. */
export interface LeavingBox {
	height: number;
	paddingTop: number;
	paddingBottom: number;
	marginBottom: number;
	borderWidth: number;
}

/** The styles a row carries at progress `t`, where 1 is untouched and 0 is gone. */
export function leavingStyle(box: LeavingBox, t: number): string {
	const fade = Math.min(1, t / FADE_SHARE);
	return [
		'overflow: hidden',
		`opacity: ${fade}`,
		`height: ${t * box.height}px`,
		`padding-top: ${t * box.paddingTop}px`,
		`padding-bottom: ${t * box.paddingBottom}px`,
		`margin-bottom: ${t * box.marginBottom}px`,
		`border-width: ${t * box.borderWidth}px`
	].join('; ');
}

/** Reads a row's box the way the browser resolved it, before it starts to close. */
function boxOf(node: HTMLElement): LeavingBox {
	const style = getComputedStyle(node);
	const px = (value: string) => parseFloat(value) || 0;
	return {
		height: node.getBoundingClientRect().height,
		paddingTop: px(style.paddingTop),
		paddingBottom: px(style.paddingBottom),
		marginBottom: px(style.marginBottom),
		borderWidth: px(style.borderTopWidth)
	};
}

/** `transition:leaving`; `duration: 0` (reduced motion) removes the row and corrects the offset in one step. */
export function leaving(node: HTMLElement, { duration = LEAVE_MS }: { duration?: number } = {}) {
	const box = boxOf(node);
	const scroller = scrollingAncestor(node as unknown as Parameters<typeof scrollingAncestor>[0]);
	const element = scroller as unknown as HTMLElement | null;
	let lastHeight = element?.scrollHeight ?? 0;
	// Carried, not read back: at the list's end the browser shortens `scrollTop` itself, and subtracting again gave the pixels back twice.
	let aim = element?.scrollTop ?? 0;

	return {
		duration,
		easing: cubicOut,
		css: (t: number) => leavingStyle(box, t),
		tick: () => {
			if (!element) return;
			// Read from the list, not the row's box: the last row of a group takes no gap with it, and computing it gave back 8px too many.
			const height = element.scrollHeight;
			const lost = lastHeight - height;
			// Follow the list every frame, or a stale height counts the same pixels twice.
			lastHeight = height;
			if (lost <= 0) return;
			aim -= lost;
			element.scrollTop = placeAfter(aim, 0, height - element.clientHeight);
		}
	};
}
