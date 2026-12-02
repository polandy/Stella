import type { ActionReturn } from 'svelte/action';
import { prefersReducedMotion } from 'svelte/motion';
import type { TransitionConfig } from 'svelte/transition';
import { expandMs, fadeMs, gapToTakeUp, glidePlan, revealFrame, standardEasing } from './motion';

// The DOM adapter for `motion.ts` (docs/dev/05 §5.11): it holds the browser APIs and decides nothing; scrolling lives in `scroll.svelte.ts`.

// Svelte passes the direction to a deferred transition; its types leave the argument out.
type DeferredTransition = (options?: { direction?: 'in' | 'out' | 'both' }) => TransitionConfig;

// A leaving block turns `inert` at once so nothing fading can be tabbed or tapped; focus inside is blurred too, or Section's hand-back would read the wrong answer.
function leave(node: HTMLElement) {
	node.inert = true;
	const active = document.activeElement;
	if (active instanceof HTMLElement && node.contains(active)) active.blur();
}

/** The box the reveal grows from nothing to, measured once at rest so a reversal aims true. */
interface Box {
	height: number;
	paddingTop: number;
	paddingBottom: number;
	marginTop: number;
	marginBottom: number;
	borderTop: number;
	borderBottom: number;
	/** The negative margins that cancel the parent's gap while the block is closed. */
	closedMarginTop: number;
	closedMarginBottom: number;
}

/** The row gap the parent puts beside this block, if it lays its children out in a column. */
function parentRowGap(node: HTMLElement): number {
	if (!node.parentElement) return 0;
	const style = getComputedStyle(node.parentElement);
	const column =
		style.display.includes('grid') ||
		(style.display.includes('flex') && style.flexDirection.startsWith('column'));
	return column ? parseFloat(style.rowGap) || 0 : 0;
}

function measure(node: HTMLElement): Box {
	const style = getComputedStyle(node);
	const px = (value: string) => parseFloat(value) || 0;
	const closed = gapToTakeUp({
		gap: parentRowGap(node),
		siblingBefore: node.previousElementSibling !== null,
		siblingAfter: node.nextElementSibling !== null
	});
	return {
		closedMarginTop: closed.top,
		closedMarginBottom: closed.bottom,
		height: px(style.height),
		paddingTop: px(style.paddingTop),
		paddingBottom: px(style.paddingBottom),
		marginTop: px(style.marginTop),
		marginBottom: px(style.marginBottom),
		borderTop: px(style.borderTopWidth),
		borderBottom: px(style.borderBottomWidth)
	};
}

/** Height and fade together so what is below glides; reverses mid-way; `overflow: clip`, not `hidden`, so a field focused inside cannot scroll the block. */
export function reveal(node: HTMLElement): DeferredTransition {
	const reduced = prefersReducedMotion.current;
	// Measured now, at rest: once it moves, the computed height is the animated one.
	const box = measure(node);
	return ({ direction } = {}) => {
		if (direction === 'out') leave(node);
		return {
			duration: expandMs(reduced),
			easing: standardEasing,
			css: (t) => {
				const frame = revealFrame(t);
				const of = (px: number) => `${px * frame.height}px`;
				const margin = (open: number, closed: number) =>
					`${open * frame.height + closed * (1 - frame.height)}px`;
				return [
					'overflow: clip',
					`opacity: ${frame.opacity}`,
					`height: ${of(box.height)}`,
					`padding-top: ${of(box.paddingTop)}`,
					`padding-bottom: ${of(box.paddingBottom)}`,
					`margin-top: ${margin(box.marginTop, box.closedMarginTop)}`,
					`margin-bottom: ${margin(box.marginBottom, box.closedMarginBottom)}`,
					`border-top-width: ${of(box.borderTop)}`,
					`border-bottom-width: ${of(box.borderBottom)}`
				].join(';');
			}
		};
	};
}

/** One of two alternatives fading in or out over the other, inside a gliding box. */
export function crossfade(node: HTMLElement): DeferredTransition {
	const reduced = prefersReducedMotion.current;
	return ({ direction } = {}) => {
		if (direction === 'out') leave(node);
		return { duration: fadeMs(reduced), easing: standardEasing, css: (t) => `opacity: ${t}` };
	};
}

export interface GlideOptions {
	/** What the box shows; a change of it is what glides. Anything else that resizes it does not. */
	key: unknown;
	/** The height the box is going to, when its own natural height is not it (`Swap`). */
	target?: () => number;
	/** The glide has arrived — or there was none to make; `grew` says which way it went. */
	onsettled?: (grew: boolean) => void;
}

/** Only a change of `key` glides; `data-motion` (`moving`/`settled`) is what a test waits on instead of a duration (docs/dev/08 §8.4.2). */
export function glide(node: HTMLElement, options: GlideOptions): ActionReturn<GlideOptions> {
	let key = options.key;
	let current = options;
	let running: Animation | null = null;
	// Kept by a ResizeObserver (after layout, before the next frame), so on a key change it still holds the height on screen.
	let drawn = node.getBoundingClientRect().height;
	const observer = new ResizeObserver(() => {
		drawn = node.getBoundingClientRect().height;
	});
	observer.observe(node);
	node.dataset.motion = 'settled';

	function settle(grew: boolean) {
		running = null;
		node.style.overflow = '';
		node.dataset.motion = 'settled';
		current.onsettled?.(grew);
	}

	function start() {
		// Mid-glide the box stands at the animated height; that is where the next one starts.
		const from = running ? node.getBoundingClientRect().height : drawn;
		running?.cancel();
		running = null;
		const to = current.target ? current.target() : node.getBoundingClientRect().height;
		const plan = glidePlan({ from, to, reducedMotion: prefersReducedMotion.current });
		if (!plan) {
			settle(to > from);
			return;
		}
		node.dataset.motion = 'moving';
		node.style.overflow = 'clip';
		const animation = node.animate([{ height: `${plan.from}px` }, { height: `${plan.to}px` }], {
			duration: plan.durationMs,
			easing: plan.easing
		});
		running = animation;
		animation.onfinish = () => {
			if (running === animation) settle(plan.to > plan.from);
		};
	}

	return {
		update(next) {
			current = next;
			if (Object.is(next.key, key)) return;
			key = next.key;
			// After the content changed (the update may run before the blocks inside) and before the frame is drawn.
			queueMicrotask(start);
		},
		destroy() {
			observer.disconnect();
			running?.cancel();
		}
	};
}

/** A veiled private entry's blur clears rather than the text popping in (docs/dev/02 §2.10.1); with reduced motion it is simply there. */
export function unveil(_node: Element): TransitionConfig {
	return {
		duration: fadeMs(prefersReducedMotion.current),
		easing: standardEasing,
		css: (t) => `filter: blur(${((1 - t) * 7).toFixed(2)}px)`
	};
}
