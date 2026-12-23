import { describe, expect, it } from 'bun:test';
import { containerStub, controller, coreWithContainer } from './explorer-fixtures';

describe('the width the canvas is drawn at', () => {
	it('is published on the container when the map is built', () => {
		const container = containerStub();
		const cy = coreWithContainer(container.element);
		cy.width = () => 412;
		controller(cy);
		expect(container.canvasWidth()).toBe('412');
	});

	it('follows each new measurement', () => {
		const container = containerStub();
		const cy = coreWithContainer(container.element);
		cy.width = () => 412;
		controller(cy);
		cy.width = () => 320;
		expect(container.canvasWidth()).toBe('412');
		cy.emit('resize');
		expect(container.canvasWidth()).toBe('320');
	});

	// Cytoscape watches the container's attributes, so a rewrite of the same value would resize for ever.
	it('is not written again while it stays the same', () => {
		const container = containerStub();
		const cy = coreWithContainer(container.element);
		cy.width = () => 412;
		controller(cy);
		cy.emit('resize');
		cy.emit('resize');
		expect(container.writes('data-canvas-width')).toBe(1);
	});
});
