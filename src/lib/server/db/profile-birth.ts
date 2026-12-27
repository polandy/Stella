import { sql } from 'drizzle-orm';
import type { DatePrecision } from '../../dates/partial-date';

// The one read of a profile's birth date (docs/dev/03 §3.4); `storedBirth` is the write. Table names are spelled out as in `recorded-birth.ts`.

/** An estimated year with no birth date beside it reads as that year with precision `age`. */
export const profileBirth = {
	birthDate: sql<string | null>`coalesce("contact"."birth_date", "contact"."birth_year_estimate")`,
	birthDatePrecision: sql<DatePrecision>`(case
		when "contact"."birth_date" is null and "contact"."birth_year_estimate" is not null then 'age'
		else "contact"."birth_date_precision"
	end)`
};
