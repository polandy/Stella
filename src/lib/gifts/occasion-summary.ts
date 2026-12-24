// How far one occasion's gifts are, per person (docs/dev/features/2.25-gifts.md §2.25.5).

export interface OccasionSummary {
	people: number;
	/** People with a bought gift waiting. */
	ready: number;
	/** People with ideas but nothing bought. */
	toBuy: number;
}

/** The recipients of one occasion, each of whom has a gift. */
export function occasionSummary(
	recipients: readonly { tally: { done: number } }[]
): OccasionSummary {
	const ready = recipients.filter(({ tally }) => tally.done > 0).length;
	return { people: recipients.length, ready, toBuy: recipients.length - ready };
}
