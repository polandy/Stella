import type { Core, EventObject, Layouts } from 'cytoscape';

// Publishes on the container whether the canvas still moves; the e2e suite reads positions once it says `settled`.

const LAYOUT_STATE_ATTRIBUTE = 'data-layout';
const SETTLING = 'settling';
const SETTLED = 'settled';

/** Cytoscape hands the layout instance along with its own lifecycle events. */
interface LayoutEvent extends EventObject {
	layout: Layouts;
}

export interface Motion {
	/** Runs an animation that counts as the canvas moving until it completes. */
	whileMoving(start: (complete: () => void) => void): void;
	/** Runs `run` once the canvas is at rest; only the last one asked runs. */
	afterSettling(run: () => void): void;
	atRest(): boolean;
	/** Calls `listener` every time the canvas comes to rest. */
	onRest(listener: () => void): void;
	/** Stops every layout still running, before the core goes. */
	stopLayouts(): void;
}

export function trackMotion(cy: Core): Motion {
	const container = cy.container();
	const setLayoutState = (state: string) => container?.setAttribute(LAYOUT_STATE_ATTRIBUTE, state);

	// Every running layout, stopped at teardown: a layout survives `destroy` and would throw on the gone renderer.
	const running = new Set<Layouts>();
	// Animations from an expand still under way; positions move until they end.
	let moving = 0;
	let onceSettled: (() => void) | undefined;
	const restListeners: (() => void)[] = [];
	const atRest = () => running.size === 0 && moving === 0;

	// Only the last layout to finish, with nothing else moving, brings the canvas to rest.
	const publishLayoutState = () => {
		const settled = atRest();
		setLayoutState(settled ? SETTLED : SETTLING);
		if (settled && onceSettled) {
			const run = onceSettled;
			onceSettled = undefined;
			run();
		}
		if (settled) restListeners.forEach((listener) => listener());
	};

	setLayoutState(SETTLING);
	cy.on('layoutstart', (e) => {
		running.add((e as LayoutEvent).layout);
		publishLayoutState();
	});
	cy.on('layoutstop', (e) => {
		running.delete((e as LayoutEvent).layout);
		publishLayoutState();
	});

	return {
		whileMoving(start) {
			moving++;
			publishLayoutState();
			start(() => {
				moving--;
				publishLayoutState();
			});
		},

		afterSettling(run) {
			if (atRest()) run();
			else onceSettled = run;
		},

		atRest,

		onRest(listener) {
			restListeners.push(listener);
		},

		stopLayouts() {
			// A snapshot: stopping a layout makes it announce itself out of the set.
			for (const layout of [...running]) layout.stop();
			running.clear();
		}
	};
}
