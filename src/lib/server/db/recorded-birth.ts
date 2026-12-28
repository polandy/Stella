import { sql } from 'drizzle-orm';
import { profileBirth } from './profile-birth';

/** The birth date on record (docs/dev/02 §2.13.2): the profile's day, else its estimate; beside a day without a year the estimate, which an age counts from. `birthOf` reads a bare year beside such a day as the estimate. No row counts any more (ADR-152). */
export const recordedBirth = sql<string | null>`(case
	when "contact"."birth_date_precision" = 'month_day' and "contact"."birth_year_estimate" is not null
		then "contact"."birth_year_estimate"
	else ${profileBirth.birthDate}
end)`;

/** What `birthOf` reads, for a query over `contact`. */
export const birthColumns = {
	recordedBirth,
	birthDatePrecision: profileBirth.birthDatePrecision
};
