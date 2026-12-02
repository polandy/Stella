// One send round at a time, a send asked meanwhile runs once more after; watchers are told when the last round ends, even if it threw, or a form waits for ever.

export interface SendRoundsDeps {
	/** Send what waits. May throw; the items it took stay queued for the next chance. */
	round: () => Promise<void>;
	/** The rounds are over: tell every save still watched what became of it. */
	roundOver: () => void;
	/** A round threw. */
	failed: (error: unknown) => void;
}

/** A `send` that runs `round` as described above, and never rejects. */
export function sendRounds({ round, roundOver, failed }: SendRoundsDeps): () => Promise<void> {
	let sending = false;
	let again = false;

	return async function send(): Promise<void> {
		if (sending) {
			again = true;
			return;
		}
		sending = true;
		try {
			do {
				again = false;
				try {
					await round();
				} catch (error) {
					failed(error);
				}
			} while (again);
		} finally {
			sending = false;
		}
		roundOver();
	};
}
