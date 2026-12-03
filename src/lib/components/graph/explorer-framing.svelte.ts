import { tick } from 'svelte';
import type { ExplorerController } from '#lib/graph/cytoscape/explorer.js';
import type { Outside } from '#lib/graph/cytoscape/viewport.js';

export interface ExplorerFramingInput {
	frame: () => HTMLElement | undefined;
	controller: () => ExplorerController | null;
	ready: () => boolean;
	/** Whether a peek panel is (about to be) open. */
	peekOpen: () => boolean;
}

/** What the toolbar and a peek panel cover of the canvas, told to it so framing keeps clear of both. Call during component init. */
export function explorerFraming(input: ExplorerFramingInput) {
	let toolbar = $state<HTMLDivElement>();
	let toolbarHeight = $state(0);
	/** Screen pixels a peek panel beside the map covers at its right. */
	let coveredRight = $state(0);
	/** Who of the family tree stands off screen, as the canvas last told it. */
	let outside = $state<Outside>({ left: 0, right: 0 });

	const toolbarBottom = () => (toolbar ? toolbar.offsetTop + toolbarHeight : 0);

	// Framing keeps the wrapping toolbar's measured strip free.
	$effect(() => {
		const inset = toolbarBottom();
		const canvas = input.controller();
		if (!input.ready() || !canvas) return;
		canvas.setTopInset(inset);
	});

	// The next framing keeps clear of the peek panel, read from the layout so a sliding panel counts where it will stand.
	$effect(() => {
		const open = input.peekOpen();
		if (!input.ready() || !input.controller()) return;
		void tick().then(() => {
			const frame = input.frame();
			const canvas = input.controller();
			const panel = open ? (frame?.querySelector<HTMLElement>('aside') ?? null) : null;
			if (!frame || !panel) {
				coveredRight = 0;
				canvas?.setCovered({ right: 0, bottom: 0 });
				return;
			}
			const beside = panel.offsetLeft > frame.clientWidth / 2;
			coveredRight = beside ? frame.clientWidth - panel.offsetLeft : 0;
			canvas?.setCovered(
				beside
					? { right: coveredRight, bottom: 0 }
					: { right: 0, bottom: frame.clientHeight - panel.offsetTop }
			);
		});
	});

	return {
		toolbarBottom,
		get toolbar() {
			return toolbar;
		},
		set toolbar(element: HTMLDivElement | undefined) {
			toolbar = element;
		},
		get toolbarHeight() {
			return toolbarHeight;
		},
		set toolbarHeight(height: number) {
			toolbarHeight = height;
		},
		get coveredRight() {
			return coveredRight;
		},
		get outside() {
			return outside;
		},
		set outside(next: Outside) {
			outside = next;
		}
	};
}
