// How far one occasion's gifts are, per person (docs/dev/features/2.25-gifts.md §2.25.5).

export interface OccasionSummary {
	people: number;
	/** People with a bought gift waiting. */
	ready: number;
	/** People with ideas but nothing bought. */
	toBuy: number;
	nothing: number;
	firstWithNothing: string | null;
}

export function occasionSummary(
	recipients: readonly {
		contactName: string;
		tally: { done: number; assigned: number; free: number };
	}[]
): OccasionSummary {
	const summary: OccasionSummary = {
		people: recipients.length,
		ready: 0,
		toBuy: 0,
		nothing: 0,
		firstWithNothing: null
	};
	for (const { contactName, tally } of recipients) {
		if (tally.done > 0) summary.ready++;
		else if (tally.assigned + tally.free > 0) summary.toBuy++;
		else {
			summary.nothing++;
			summary.firstWithNothing ??= contactName;
		}
	}
	return summary;
}
