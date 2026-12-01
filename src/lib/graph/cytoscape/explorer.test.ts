import { describe, expect, it } from 'bun:test';
import cytoscape from 'cytoscape';
import {
	node,
	core,
	linkedPair,
	controller,
	layoutNames,
	containerStub,
	coreWithContainer,
	layoutStub,
	announce
} from './explorer-fixtures';

describe('explorerFromCore', () => {
	it('drives the core it was handed', () => {
		const cy = core();
		const explorer = controller(cy);

		explorer.setGraph([node('a'), node('b'), node('c')]);
		expect(
			cy
				.nodes()
				.map((n) => n.id())
				.sort()
		).toEqual(['a', 'b', 'c']);

		explorer.setVisible(new Set(['a']), new Set());
		expect(cy.$id('a').hasClass('filtered-out')).toBe(false);
		expect(cy.$id('b').hasClass('filtered-out')).toBe(true);

		explorer.highlightNeighborhood('a');
		expect(cy.$id('a').hasClass('selected')).toBe(true);
	});

	it('arranges the graph itself, rather than leaving the first layout to the constructor', () => {
		const cy = core();
		const names = layoutNames(cy);

		controller(cy);

		expect(names).toEqual(['cose', 'preset']);
	});

	it('measures how much room each node takes', () => {
		const cy = linkedPair();
		const explorer = controller(cy);

		const size = explorer.sizeOf('a');

		expect(size.width).toBeGreaterThan(0);
		expect(size.height).toBeGreaterThan(0);
	});

	it('measures a node with or without the room its "+N" badge reaches out into', () => {
		const cy = cytoscape({ headless: true, styleEnabled: true, elements: [{ data: { id: 'a' } }] });
		const explorer = controller(cy);
		const bare = explorer.sizeOf('a');

		cy.$id('a').style('bounds-expansion', '16px 4px 8px 2px');

		expect(explorer.sizeOf('a', { badge: false })).toEqual(bare);
		expect(explorer.sizeOf('a')).toEqual({ width: bare.width + 6, height: bare.height + 24 });
	});

	it('destroys the core once, however often it is asked', () => {
		const cy = core();
		const explorer = controller(cy);

		explorer.destroy();
		expect(cy.destroyed()).toBe(true);
		explorer.destroy();
		expect(cy.destroyed()).toBe(true);
	});

	it('stops a layout that is still running, so no frame lands after the core is gone', () => {
		const cy = core();
		const explorer = controller(cy);
		const stopped: string[] = [];
		announce(cy, 'layoutstart', layoutStub('running', stopped));

		explorer.destroy();

		expect(stopped).toEqual(['running']);
	});

	it('stops every layout that has started, not only the most recent one', () => {
		// Two layouts in flight at once: a tidy-up while the opening arrangement still moves.
		const cy = core();
		const explorer = controller(cy);
		const stopped: string[] = [];
		announce(cy, 'layoutstart', layoutStub('opening', stopped));
		announce(cy, 'layoutstart', layoutStub('tidy', stopped));

		explorer.destroy();

		expect(stopped.sort()).toEqual(['opening', 'tidy']);
	});

	it('leaves a layout that has already come to rest alone', () => {
		const cy = core();
		const explorer = controller(cy);
		const stopped: string[] = [];
		const settledLayout = layoutStub('settled', stopped);
		announce(cy, 'layoutstart', settledLayout);
		announce(cy, 'layoutstop', settledLayout);

		explorer.destroy();

		expect(stopped).toEqual([]);
	});

	it('keeps the canvas marked as moving until the last layout has stopped', () => {
		// The e2e suite reads positions as soon as this says `settled`.
		const container = containerStub();
		const cy = coreWithContainer(container.element);
		const stopped: string[] = [];
		const opening = layoutStub('opening', stopped);
		const tidy = layoutStub('tidy', stopped);

		controller(cy);
		expect(container.layoutState()).toBe('settling');

		announce(cy, 'layoutstart', opening);
		announce(cy, 'layoutstart', tidy);
		announce(cy, 'layoutstop', opening);
		expect(container.layoutState()).toBe('settling');

		announce(cy, 'layoutstop', tidy);
		expect(container.layoutState()).toBe('settled');
	});

	it('lets every call that arrives after the teardown fall away', () => {
		const cy = core();
		const explorer = controller(cy);
		explorer.destroy();

		// Unguarded, setGraph alone throws on a torn-down core.
		expect(() => {
			explorer.setGraph([node('a'), node('c')]);
			explorer.setVisible(new Set(['a']), new Set());
			explorer.highlightNeighborhood('a');
			explorer.highlightPath(['a', 'b']);
			explorer.focus('a');
			explorer.setStylesheet([]);
			explorer.arrange();
			explorer.arrangeAt({ positions: new Map([['a', { x: 1, y: 1 }]]), bows: new Map() });
		}).not.toThrow();
	});
});
