import { fieldInView, panelPlacement, type PanelPlacement } from './panel-placement';

/** Re-applies on scroll, resize and keyboard viewport changes; `null` when the field left the screen; returns the stop function. */
export function watchPlacement(
	field: HTMLElement,
	apply: (placement: PanelPlacement | null) => void
): () => void {
	const vv = window.visualViewport;
	const update = () => {
		const r = field.getBoundingClientRect();
		const view = vv
			? { top: vv.offsetTop, bottom: vv.offsetTop + vv.height }
			: { top: 0, bottom: window.innerHeight };
		apply(fieldInView(r, view) ? panelPlacement({ field: r, view }) : null);
	};
	update();
	window.addEventListener('scroll', update, true);
	window.addEventListener('resize', update);
	vv?.addEventListener('resize', update);
	vv?.addEventListener('scroll', update);
	return () => {
		window.removeEventListener('scroll', update, true);
		window.removeEventListener('resize', update);
		vv?.removeEventListener('resize', update);
		vv?.removeEventListener('scroll', update);
	};
}
