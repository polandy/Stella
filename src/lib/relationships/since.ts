import { isWholeDay } from '../dates/calendar';
import { comparePartialDates } from '../dates/partial-date';
import type { RelationshipCategory } from './categories';
import type { RelationshipSide } from './type-options';

// A family tie begins at the younger one's birth, so the form prefills it, editable and never stored as is; other links have no such day.

/** What this needs to know about either endpoint; `null` while nobody is picked. */
export interface BirthDated {
	/** `YYYY-MM-DD`, a year-less `--MM-DD`, or a bare year — see docs/dev/03 §3.4. */
	birthDate?: string | null;
}

/** The type and side a picker entry reads, as far as this rule cares. */
export interface KinChoice {
	category: RelationshipCategory;
	symmetric: boolean;
	side: RelationshipSide;
}

/** The value only if it names a whole day that happened; a since day has to be one. */
function wholeDay(value: string | null | undefined): string | null {
	if (!value) return null;
	return isWholeDay(value) ? value : null;
}

/** The later-born, by the side for directed family types; symmetric ones need both dates. */
function youngerOf(
	choice: KinChoice,
	self: BirthDated | null,
	target: BirthDated | null
): string | null {
	if (choice.category !== 'family') return null;
	if (!choice.symmetric) return wholeDay((choice.side === 'forward' ? target : self)?.birthDate);

	const ours = wholeDay(self?.birthDate);
	const theirs = wholeDay(target?.birthDate);
	if (!ours || !theirs) return null;
	const order = comparePartialDates(
		{ value: ours, precision: 'full' },
		{ value: theirs, precision: 'full' }
	);
	return order !== null && order > 0 ? ours : theirs;
}

/** The since day to prefill, or `''`. */
export function sinceDateFromBirth(
	choice: KinChoice,
	self: BirthDated | null,
	target: BirthDated | null
): string {
	return youngerOf(choice, self, target) ?? '';
}
