// One glide for a height, one fade, one easing (docs/dev/05 §5.11); pure, so timing is tested without a browser.

import { MOTION } from '../design/tokens';

/** For motion computed in script (Svelte samples it per frame); Newton's method on x, bisection where the slope is flat. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
	const ax = 3 * x1 - 3 * x2 + 1;
	const bx = 3 * x2 - 6 * x1;
	const cx = 3 * x1;
	const ay = 3 * y1 - 3 * y2 + 1;
	const by = 3 * y2 - 6 * y1;
	const cy = 3 * y1;
	const curveX = (s: number) => ((ax * s + bx) * s + cx) * s;
	const curveY = (s: number) => ((ay * s + by) * s + cy) * s;
	const slopeX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;

	const PRECISION = 1e-7;
	function parameterFor(x: number): number {
		let s = x;
		for (let i = 0; i < 8; i++) {
			const error = curveX(s) - x;
			if (Math.abs(error) < PRECISION) return s;
			const slope = slopeX(s);
			if (Math.abs(slope) < 1e-6) break;
			s -= error / slope;
		}
		let low = 0;
		let high = 1;
		s = x;
		while (high - low > PRECISION) {
			if (curveX(s) < x) low = s;
			else high = s;
			s = (low + high) / 2;
		}
		return s;
	}

	return (x: number) => {
		if (x <= 0) return 0;
		if (x >= 1) return 1;
		return curveY(parameterFor(x));
	};
}

function parseCubicBezier(css: string): [number, number, number, number] {
	const numbers = /^cubic-bezier\(([^)]*)\)$/.exec(css)?.[1].split(',').map(Number);
	if (numbers?.length !== 4 || numbers.some(Number.isNaN)) {
		throw new Error(`MOTION.easing is not a cubic-bezier(): ${css}`);
	}
	return [numbers[0], numbers[1], numbers[2], numbers[3]];
}

/** `--ease-standard`, as a function of progress. */
export const standardEasing = cubicBezier(...parseCubicBezier(MOTION.easing));

/** One frame of a reveal: the share of the block's height shown, and its opacity. */
export interface RevealFrame {
	height: number;
	opacity: number;
}

/** `position` is the eased share open (0 closed … 1 open); the content has faded in by `MOTION.fadeMs`, well before the box is fully grown. */
export function revealFrame(position: number): RevealFrame {
	return { height: position, opacity: Math.min(1, position / FADED_IN_AT) };
}

/** The eased position the box has reached when the fade time is up. */
const FADED_IN_AT = standardEasing(MOTION.fadeMs / MOTION.expandMs);

/** A height glide the adapter hands to the browser. */
export interface GlidePlan {
	from: number;
	to: number;
	durationMs: number;
	easing: string;
}

/** Less than a pixel is not a change anybody sees, only a shimmer. */
const SMALLEST_GLIDE_PX = 1;

/** `null` when there is nothing to glide or the reader asked for less motion, who gets the new height at once. */
export function glidePlan(input: {
	from: number;
	to: number;
	reducedMotion: boolean;
}): GlidePlan | null {
	if (input.reducedMotion || Math.abs(input.to - input.from) < SMALLEST_GLIDE_PX) return null;
	return { from: input.from, to: input.to, durationMs: MOTION.expandMs, easing: MOTION.easing };
}

/** How long a reveal takes; with reduced motion the switch is instant. */
export function expandMs(reducedMotion: boolean): number {
	return reducedMotion ? 0 : MOTION.expandMs;
}

/** How long a crossfade takes; with reduced motion the switch is instant. */
export function fadeMs(reducedMotion: boolean): number {
	return reducedMotion ? 0 : MOTION.fadeMs;
}

/** How the page moves to keep something in view: smoothly, or at once with reduced motion. */
export function scrollBehavior(reducedMotion: boolean): ScrollBehavior {
	return reducedMotion ? 'auto' : 'smooth';
}

/** A flex or grid gap cannot be animated, so the closed block wears a negative margin cancelling it, above unless it is the first sibling. */
export function gapToTakeUp(input: {
	gap: number;
	siblingBefore: boolean;
	siblingAfter: boolean;
}): { top: number; bottom: number } {
	if (input.gap === 0) return { top: 0, bottom: 0 };
	if (input.siblingBefore) return { top: -input.gap, bottom: 0 };
	if (input.siblingAfter) return { top: 0, bottom: -input.gap };
	return { top: 0, bottom: 0 };
}

/** A card whose top is in the upper half of the view holds still; lower, under the bar or off screen, it glides to just under the bar (docs/dev/05 §5.11). */
export function glideToOpenedForm(input: {
	cardTop: number;
	viewTop: number;
	viewBottom: number;
}): boolean {
	const middle = (input.viewTop + input.viewBottom) / 2;
	return input.cardTop < input.viewTop || input.cardTop > middle;
}

/** The glide an opening made, owed to `settleOpenedForm`; the two land in either order (reduced motion ends the reveal first), so each opening starts owing nothing. */
export function openedFormGlide(): {
	opening: () => void;
	opened: (glided: boolean) => void;
	settle: () => boolean;
} {
	let owed = false;
	return {
		opening: () => {
			owed = false;
		},
		opened: (glided) => {
			owed = glided;
		},
		settle: () => {
			const was = owed;
			owed = false;
			return was;
		}
	};
}

/** Not `scrollIntoView`, which scrolls every ancestor and drags a phone's sticky bars off screen; `nearest` lets the top win when it does not fit. */
export function scrollTopToShow(input: {
	scrollTop: number;
	maxScrollTop: number;
	viewTop: number;
	viewBottom: number;
	element: { top: number; bottom: number; marginTop: number };
	block: 'start' | 'nearest';
}): number {
	const { scrollTop, viewTop, viewBottom, element } = input;
	const toTop = scrollTop + element.top - element.marginTop - viewTop;
	const clamp = (top: number) => Math.min(Math.max(top, 0), input.maxScrollTop);
	if (input.block === 'start') return clamp(toTop);
	const fits = element.bottom - element.top + element.marginTop <= viewBottom - viewTop;
	if (element.top - element.marginTop < viewTop || !fits) return clamp(toTop);
	if (element.bottom > viewBottom) return clamp(scrollTop + element.bottom - viewBottom);
	return scrollTop;
}
