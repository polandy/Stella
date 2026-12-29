// The layout reissues a held navigation after sending removals; by then the reader may be elsewhere, so only the latest counts (docs/dev/04 §4.9).

/** Hands out one turn per navigation; a turn is current until the next one is taken. */
export interface NavigationTurns {
	/** Take the turn for a navigation starting now; ask the result whether it is still latest. */
	take(): () => boolean;
}

export function navigationTurns(): NavigationTurns {
	let latest = 0;
	return {
		take() {
			const mine = ++latest;
			return () => mine === latest;
		}
	};
}

/** A step the layout takes again itself, after sending removals, is the one the reader already took. */
export interface RepeatedSteps {
	/** Take the held step again. */
	repeat(step: () => void): void;
	/** Asked on every `popstate`: true once, for the repeated step. */
	wasRepeat(): boolean;
}

export function repeatedSteps(): RepeatedSteps {
	let due = false;
	return {
		repeat(step) {
			due = true;
			step();
		},
		wasRepeat() {
			const was = due;
			due = false;
			return was;
		}
	};
}

/** What SvelteKit's `page` says of the address: its own, and the one a shallow step laid over it. */
export interface HeldPage {
	url: { href: string };
	shallow: { url: { href: string } } | null;
}

/** The router answers a held back or forward step with one of its own; until that lands the address is the other page's. */
export interface StepsHome {
	/** The router has been told to step back to `page`. */
	started(page: HeldPage): void;
	/** Told the address on every `popstate`: true once, when it is the router's step landing. */
	landed(href: string): boolean;
	/** Resolves once the step has landed; at once when none is under way. */
	settled(): Promise<void>;
}

export function stepsHome(): StepsHome {
	let underWay: { hrefs: string[]; waiting: (() => void)[] } | null = null;
	return {
		started({ url, shallow }) {
			// Both: a native hash link moves `url` and leaves an earlier shallow address standing.
			const hrefs = shallow ? [url.href, shallow.url.href] : [url.href];
			// Held again before the first step landed: whoever waits already goes with this one.
			underWay = { hrefs, waiting: underWay?.waiting ?? [] };
		},
		landed(href) {
			if (!underWay?.hrefs.includes(href)) return false;
			const { waiting } = underWay;
			underWay = null;
			for (const go of waiting) go();
			return true;
		},
		settled: () =>
			new Promise((resolve) => {
				if (underWay) underWay.waiting.push(resolve);
				else resolve();
			})
	};
}
