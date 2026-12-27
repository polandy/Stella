import type { Band } from './menu';

/** How far up the toasts stand from their place `rest`, so none covers a bar at the foot of the page (docs/dev/05 §5.7). */
export function toastLift(rest: Band, bars: readonly Band[], gap: number): number {
	const covered = bars.filter((bar) => bar.top - gap < rest.bottom && bar.bottom > rest.top);
	return Math.max(0, ...covered.map((bar) => rest.bottom - bar.top + gap));
}
