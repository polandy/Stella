import type { AuthUser } from './auth/accounts';
import { listContacts } from './domain/contacts/directory';
import { contextOfPeople } from './domain/contacts/person-context';
import { peopleStampOf } from './domain/contacts/people-stamp';
import { namesakesOn } from '../people/namesakes';
import type { PeopleServices } from './services/people';
import { systemClock } from './clock';
import { todayFor } from '#lib/dates/today.js';

// The shell's people for ⌘K and every picker (docs/dev/05 §5.4), with namesakes' visible links and circles (docs/dev/02 §2.2.3), read once; the stamp tells a page whether they are current (docs/dev/04 §4.9).

/** The edge hands in `locals.services.people`. */
export type ShellPeopleDeps = Pick<
	PeopleServices,
	'contactDirectoryDeps' | 'personContextDeps' | 'peopleStampDeps'
>;

/** As `user` may see them, and the stamp of exactly that. */
export async function readShellPeople(deps: ShellPeopleDeps, user: AuthUser) {
	const viewer = { id: user.id, householdId: user.householdId };
	// One reading of the clock, so the context and its stamp are about the same day.
	const today = todayFor(systemClock);
	const [contacts, peopleStamp] = await Promise.all([
		listContacts(deps.contactDirectoryDeps, viewer),
		stampFor(deps, user, today)
	]);
	// Only namesakes are ever given a second line, so only their links and circles are read.
	const peopleContext = await contextOfPeople(deps.personContextDeps, viewer, {
		people: namesakesOn(contacts),
		selfContactId: user.selfContactId,
		today
	});
	const people = contacts.map((p) => ({
		id: p.id,
		displayName: p.displayName,
		firstName: p.firstName,
		lastName: p.lastName,
		nickname: p.nickname,
		// Found by an earlier name too, in ⌘K and every picker (docs/dev/02 §2.2).
		formerName: p.formerName,
		avatarPhotoId: p.avatarPhotoId,
		// A shared text may only mention shared people (docs/dev/02 §2.20.1).
		visibility: p.visibility,
		// What the relationship form's *since* suggestion starts from (docs/dev/02 §2.4).
		birthDate: p.birthDate,
		// What a gift's or an outing's age is counted from (docs/dev/02 §2.13.2).
		recordedBirth: p.recordedBirth,
		birthYearEstimate: p.birthYearEstimate ?? null,
		// What tells two people of the same name apart in ⌘K and the pickers (docs/dev/02 §2.2.3).
		description: p.description,
		metPlace: p.metPlace,
		metDate: p.metDate,
		// Found by and shown on its own line in ⌘K and every picker (docs/dev/02 §2.2).
		jobTitle: p.jobTitle,
		company: p.company
	}));
	return { people, peopleContext, peopleStamp };
}

/** The stamp alone, for `GET /api/people/stamp`: a few aggregates, since it is asked after every client navigation (docs/dev/04 §4.9). */
export function readPeopleStamp(deps: ShellPeopleDeps, user: AuthUser): Promise<string> {
	return stampFor(deps, user, todayFor(systemClock));
}

/** A short fingerprint of the markers the shell's people are read from (`peopleStampOf`). */
async function stampFor(
	deps: Pick<ShellPeopleDeps, 'peopleStampDeps'>,
	user: AuthUser,
	today: string
): Promise<string> {
	const viewer = { id: user.id, householdId: user.householdId };
	const markers = await peopleStampOf(deps.peopleStampDeps, viewer, {
		selfContactId: user.selfContactId,
		today
	});
	return Bun.hash(markers).toString(36);
}
