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
