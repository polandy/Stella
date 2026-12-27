import { sql } from 'drizzle-orm';
import { profileBirth } from './profile-birth';

// Table names are spelled out: Drizzle drops them from a column in a join-less select.
const birthdayRow = (dated: 'like' | 'not like') => sql`(
	select "date" from "important_date"
	where "important_date"."contact_id" = "contact"."id" and "kind" = 'birthday' and "date" ${sql.raw(dated)} '--%'
	order by "updated_at" desc limit 1
)`;

/** The birth date on record (docs/dev/02 §2.13.2): the birthday row or else the profile, one that names a year first. */
export const recordedBirth = sql<string | null>`coalesce(
	${birthdayRow('not like')},
	(case when ${profileBirth.birthDate} not like '--%' then ${profileBirth.birthDate} end),
	${birthdayRow('like')},
	${profileBirth.birthDate}
)`;

/** What `birthOf` reads, for a query over `contact`. */
export const birthColumns = {
	recordedBirth,
	birthDatePrecision: profileBirth.birthDatePrecision
};
