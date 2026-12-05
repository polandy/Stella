import { describe, expect, it } from 'bun:test';
import { watchPlacement, type PlacementEnv } from './panel-placement.svelte';
import type { PanelPlacement } from './panel-placement';

function setup() {
	let top = 100;
	let notify: () => void = () => {};
	let stopped = false;
	const field = { getBoundingClientRect: () => ({ top, bottom: top + 40 }) } as HTMLElement;
	const env: PlacementEnv = {
		window: { addEventListener() {}, removeEventListener() {}, innerHeight: 500 },
		visualViewport: null,
		layoutRoots: [],
		observe: (_targets, onChange) => {
			notify = onChange;
			return () => (stopped = true);
		}
	};
	const seen: (PanelPlacement | null)[] = [];
	const stop = watchPlacement(field, (p) => seen.push(p), env);
	return { seen, stop, move: (to: number) => ((top = to), notify()), stopped: () => stopped };
}

describe('watchPlacement', () => {
	it('re-measures when the layout shifts the field without a scroll or resize', () => {
		const w = setup();
		expect(w.seen.at(-1)?.side).toBe('below');
		w.move(400);
		expect(w.seen).toHaveLength(2);
		expect(w.seen.at(-1)?.side).toBe('above');
	});

	it('reports null once the layout pushes the field off screen', () => {
		const w = setup();
		w.move(900);
		expect(w.seen.at(-1)).toBeNull();
	});

	it('stops observing', () => {
		const w = setup();
		w.stop();
		expect(w.stopped()).toBe(true);
	});
});
