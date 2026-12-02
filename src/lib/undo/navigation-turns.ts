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
