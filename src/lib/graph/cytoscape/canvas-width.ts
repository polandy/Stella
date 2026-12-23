import type { Core } from 'cytoscape';

const CANVAS_WIDTH_ATTRIBUTE = 'data-canvas-width';

/** Publishes on the container the width the canvas is drawn at, which trails a resize (docs/dev/08 §8.2). */
export function publishCanvasWidth(cy: Core): void {
	const container = cy.container();
	const publish = () => {
		const width = String(cy.width());
		// Cytoscape resizes on any attribute write, so an unchanged one would never end.
		if (container?.getAttribute(CANVAS_WIDTH_ATTRIBUTE) === width) return;
		container?.setAttribute(CANVAS_WIDTH_ATTRIBUTE, width);
	};
	publish();
	cy.on('resize', publish);
}
