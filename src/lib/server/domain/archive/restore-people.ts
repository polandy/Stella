import { isImmichId } from '../immich/gateway';
import type { RestoreContext } from './restore-context';
import { bool, ms, record, records, str, visibilityOf, type Row } from './restore-fields';

export interface PeopleRows {
	contacts: Row[];
	immichLinks: Row[];
	/** The ids restored, which every later planner checks its pointers against. */
	knownPeople: ReadonlySet<string>;
}

/** An estimate comes as a year with `age`, or beside a day without a year (docs/dev/03 §3.4); the muted switch only beside a day. */
function birthColumns(person: Row): Row {
	const date = str(person, 'birth_date');
	const precision = str(person, 'birth_date_precision') ?? 'full';
	if (precision === 'age') {
		return {
			birth_date: null,
			birth_date_precision: 'full',
			birth_year_estimate: date,
			birthday_muted: 0
		};
	}
	const mayHaveEstimate = date === null || precision === 'month_day';
	const namesDay = date !== null && (precision === 'full' || precision === 'month_day');
	return {
		birth_date: date,
		birth_date_precision: precision,
		birth_year_estimate: mayHaveEstimate ? str(person, 'birth_year_estimate') : null,
		birthday_muted: namesDay && bool(person, 'birthday_muted') ? 1 : 0
	};
}

export function planPeople(people: readonly Row[], ctx: RestoreContext): PeopleRows {
	const { author, warn } = ctx;
	const contacts: Row[] = [];
	const knownPeople = new Set<string>();
	for (const person of people) {
		const id = str(person, 'id');
		const displayName = str(person, 'display_name');
		if (id === null || displayName === null) {
			warn({ code: 'personWithoutName' });
			continue;
		}
		knownPeople.add(id);
		contacts.push({
			id,
			household_id: ctx.householdId,
			created_by: author(person),
			visibility: visibilityOf(person),
			first_name: str(person, 'first_name'),
			last_name: str(person, 'last_name'),
			nickname: str(person, 'nickname'),
			prefix: str(person, 'prefix'),
			suffix: str(person, 'suffix'),
			former_name: str(person, 'former_name'),
			display_name: displayName,
			gender: str(person, 'gender'),
			pronouns: str(person, 'pronouns'),
			description: str(person, 'description'),
			avatar_photo_id: str(person, 'avatar'),
			...birthColumns(person),
			is_deceased: bool(person, 'deceased') ? 1 : 0,
			death_date: str(person, 'death_date'),
			job_title: str(person, 'job_title'),
			company: str(person, 'company'),
			how_we_met: str(person, 'how_we_met'),
			met_date: str(person, 'met_date'),
			met_place: str(person, 'met_place'),
			without_last_name_at: ms(person, 'without_last_name_at'),
			archived_at: ms(person, 'archived_at'),
			...ctx.stamps(person)
		});
	}

	// The id travels into Immich's URL paths, so one that is not an Immich id is refused.
	const immichLinks: Row[] = [];
	for (const person of people) {
		const contactId = str(person, 'id');
		const link = record(person.immich);
		if (contactId === null || !knownPeople.has(contactId) || link === null) continue;
		const immichPersonId = str(link, 'person');
		if (!isImmichId(immichPersonId)) {
			warn({ code: 'immichLinkIncomplete' });
			continue;
		}
		immichLinks.push({
			contact_id: contactId,
			immich_person_id: immichPersonId,
			linked_by: author(link, 'linked_by'),
			linked_at: ms(link, 'linked_at') ?? ctx.now
		});
	}

	return { contacts, immichLinks, knownPeople };
}

/** The Immich faces each person was said not to be, refused on the same terms as a link. */
export function planImmichIgnores(
	people: readonly Row[],
	knownPeople: ReadonlySet<string>,
	ctx: RestoreContext
): Row[] {
	const immichIgnores: Row[] = [];
	for (const person of people) {
		const contactId = str(person, 'id');
		if (contactId === null || !knownPeople.has(contactId)) continue;
		for (const ignored of records(person, 'immich_ignored')) {
			const immichPersonId = str(ignored, 'person');
			if (!isImmichId(immichPersonId)) {
				ctx.warn({ code: 'immichIgnoreIncomplete' });
				continue;
			}
			immichIgnores.push({
				contact_id: contactId,
				immich_person_id: immichPersonId,
				ignored_by: ctx.author(ignored, 'ignored_by'),
				ignored_at: ms(ignored, 'ignored_at') ?? ctx.now
			});
		}
	}
	return immichIgnores;
}
