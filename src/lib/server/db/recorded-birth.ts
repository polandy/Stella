import { sql } from 'drizzle-orm';
import { contact } from './schema';

// Table names are spelled out: Drizzle drops them from a column in a join-less select.
const birthdayRow = (dated: 'like' | 'not like') => sql`(
	select "date" from "important_date"
	where "important_date"."contact_id" = "contact"."id" and "kind" = 'birthday' and "date" ${sql.raw(dated)} '--%'
	order by "updated_at" desc limit 1
)`;

/** The birth date on record (docs/dev/02 §2.13.2): the birthday row or else the profile, one that names a year first. */
export const recordedBirth = sql<string | null>`coalesce(
	${birthdayRow('not like')},
	(case when "contact"."birth_date" not like '--%' then "contact"."birth_date" end),
	${birthdayRow('like')},
	"contact"."birth_date"
)`;

/** What `birthOf` reads, for a query over `contact`. */
export const birthColumns = {
	recordedBirth,
	birthDatePrecision: contact.birthDatePrecision
};
