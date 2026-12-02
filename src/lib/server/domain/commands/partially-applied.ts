/** A handler failed after part of its use case had committed: the command's claim stays, so a resend is busy rather than creating its people a second time (ADR-075). */
export class PartiallyAppliedError extends Error {
	constructor(cause: unknown) {
		super('A command failed after part of it was applied', { cause });
		this.name = 'PartiallyAppliedError';
	}
}

/** Runs a step that follows the committed part of a handler; its failure, a refusal included, is a `PartiallyAppliedError`. */
export async function afterCommit<T>(step: () => Promise<T>): Promise<T> {
	try {
		return await step();
	} catch (err) {
		throw new PartiallyAppliedError(err);
	}
}
