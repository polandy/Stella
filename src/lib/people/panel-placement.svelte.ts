import { fieldInView, panelPlacement, type PanelPlacement } from './panel-placement';

/** The browser surface the watcher reads; injectable so the tests need no DOM. */
export interface PlacementEnv {
	window: Pick<Window, 'addEventListener' | 'removeEventListener' | 'innerHeight'>;
	visualViewport: Pick<
		VisualViewport,
		'addEventListener' | 'removeEventListener' | 'offsetTop' | 'height'
	> | null;
	observe: (targets: Element[], onChange: () => void) => () => void;
	layoutRoots: Element[];
}

const browserEnv = (): PlacementEnv => ({
	window,
	visualViewport: window.visualViewport,
	layoutRoots: [document.documentElement, document.body],
	observe: (targets, onChange) => {
		const observer = new ResizeObserver(onChange);
		for (const target of targets) observer.observe(target);
		return () => observer.disconnect();
	}
});

/** Re-applies on scroll, resize, keyboard viewport and page layout changes; `null` when the field left the screen; returns the stop function. */
export function watchPlacement(
	field: HTMLElement,
	apply: (placement: PanelPlacement | null) => void,
	env: PlacementEnv = browserEnv()
): () => void {
	const { window: win, visualViewport: vv } = env;
	const update = () => {
		const r = field.getBoundingClientRect();
		const view = vv
			? { top: vv.offsetTop, bottom: vv.offsetTop + vv.height }
			: { top: 0, bottom: win.innerHeight };
		apply(fieldInView(r, view) ? panelPlacement({ field: r, view }) : null);
	};
	update();
	win.addEventListener('scroll', update, true);
	win.addEventListener('resize', update);
	vv?.addEventListener('resize', update);
	vv?.addEventListener('scroll', update);
	// Content settling above the field moves it without any scroll or resize event.
	const stopObserving = env.observe([field, ...env.layoutRoots], update);
	return () => {
		win.removeEventListener('scroll', update, true);
		win.removeEventListener('resize', update);
		vv?.removeEventListener('resize', update);
		vv?.removeEventListener('scroll', update);
		stopObserving();
	};
}
