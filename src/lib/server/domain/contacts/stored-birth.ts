import type { DatePrecision } from '../../../dates/partial-date';
import type { BirthDate } from './merge-profile';

/** The precisions `contact.birth_date_precision` holds; an estimate has its own column (docs/dev/03 §3.4). */
export type StoredDatePrecision = Exclude<DatePrecision, 'age'>;

export interface StoredBirth {
	birthDate: string | null;
	birthDatePrecision: StoredDatePrecision;
	/** Absent when the write leaves the column as it is. */
	birthYearEstimate?: string | null;
}

/** The columns a birth date is written to: an estimate replaces the date, a date with its year or none at all clears the estimate, a day without a year leaves it. */
export function storedBirth({ birthDate, birthDatePrecision }: BirthDate): StoredBirth {
	if (birthDatePrecision === 'age') {
		return { birthDate: null, birthDatePrecision: 'full', birthYearEstimate: birthDate };
	}
	if (birthDate !== null && birthDatePrecision === 'month_day') {
		return { birthDate, birthDatePrecision };
	}
	return { birthDate, birthDatePrecision, birthYearEstimate: null };
}
