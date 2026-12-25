import {
	CURRENT_RELATIONSHIP_STATUS,
	FORMER_RELATIONSHIP_STATUS,
	WIDOWED_READING,
	type TieStatus
} from './status';
import { PARTNER_TYPE_KEYS } from './type-keys';

// Widowed is read from the death of either end, never stored (docs/dev/03, `relationship.status`).

/** What a tie's reading needs to know of the person at one end. */
export interface LifeFacts {
	isDeceased: boolean;
	/** The day as stored; null while it is not known. */
	deathDate: string | null;
}

export interface TieReading {
	reading: TieStatus;
	/** The day a widowed tie ended: the earlier known death. Null when unknown or not widowed. */
	endDay: string | null;
}

/** How a tie reads: as stored, or widowed for a partnership that a death ended. */
export function tieReading(
	tie: { typeKey: string; status: string; untilDate: string | null },
	a: LifeFacts,
	b: LifeFacts
): TieReading {
	const former = tie.status === FORMER_RELATIONSHIP_STATUS;
	const dead = [a, b].filter((end) => end.isDeceased);
	const days = dead.flatMap((end) => (end.deathDate === null ? [] : [end.deathDate])).sort();
	const endedByDeath = former
		? tie.untilDate !== null && days.includes(tie.untilDate)
		: dead.length > 0;
	if (PARTNER_TYPE_KEYS.includes(tie.typeKey) && endedByDeath) {
		return { reading: WIDOWED_READING, endDay: days[0] ?? null };
	}
	return {
		reading: former ? FORMER_RELATIONSHIP_STATUS : CURRENT_RELATIONSHIP_STATUS,
		endDay: null
	};
}
