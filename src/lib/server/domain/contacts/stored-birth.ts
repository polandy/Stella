import type { DatePrecision } from '../../../dates/partial-date';

/** The precisions `contact.birth_date_precision` holds; an estimate has its own column (docs/dev/03 §3.4). */
export type StoredDatePrecision = Exclude<DatePrecision, 'age'>;

export interface StoredBirth {
	birthDate: string | null;
	birthDatePrecision: StoredDatePrecision;
	/** Absent when the write leaves the column as it is. */
	birthYearEstimate?: string | null;
	/** Cleared with any write that leaves no day, which the switch needs (ADR-152); absent otherwise. */
	birthdayMuted?: 0;
}

/** The columns a birth date is written to: an estimate replaces the date, a date with its year or none at all clears the estimate, a day without a year leaves it; no day clears the muted switch. */
export function storedBirth({
	birthDate,
	birthDatePrecision
}: {
	birthDate: string | null;
	birthDatePrecision: DatePrecision;
}): StoredBirth {
	if (birthDatePrecision === 'age') {
		return {
			birthDate: null,
			birthDatePrecision: 'full',
			birthYearEstimate: birthDate,
			birthdayMuted: 0
		};
	}
	if (birthDate !== null && birthDatePrecision === 'month_day') {
		return { birthDate, birthDatePrecision };
	}
	const noDay = birthDate === null || birthDatePrecision === 'year';
	return {
		birthDate,
		birthDatePrecision,
		birthYearEstimate: null,
		...(noDay && { birthdayMuted: 0 })
	};
}
