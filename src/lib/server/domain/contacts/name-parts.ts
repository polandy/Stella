import type { Viewer } from '../../access/visibility';
import type { Locale } from '../../../i18n/locales';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import { activityRecord, type ActivityOf } from '../activity/activity';
import { withNameEdit, type StoredName } from '../../../people/display-name';
import { EmptyContactNameError } from './profile';
import type { Contact } from './contacts';
import { clearsNoLastName } from '../../../surnames/review';

// Every name change goes through `withNameParts`, so the shown name follows its parts alike (ADR-106).

/** One person's name as it is written back, with the moment it changed. */
export interface NameWrite extends StoredName {
	id: string;
	formerName: string | null;
	/** Null when the write gives a last name, which ends *no last name* (§2.2.4.2); else left out. */
	withoutLastNameAt?: null;
	updatedAt: number;
}

/** What a write giving `lastName` does to *no last name*: ends it, or leaves it alone. */
export function noLastNameAfter(lastName: string | null): Pick<NameWrite, 'withoutLastNameAt'> {
	return clearsNoLastName(lastName) ? { withoutLastNameAt: null } : {};
}

/** The port the name use-cases write through (docs/dev/08 §8.3). */
export interface NameRepository {
	findByIdVisibleTo(viewer: Viewer, id: string): Promise<Contact | null>;
	/** Writes all of `writes` and the log entry in one transaction; false, with nothing written, if one is no longer visible. */
	writeNames(
		viewer: Viewer,
		writes: readonly NameWrite[],
		audit: ActivityOf<'contact.renamed' | 'lastNames.given'> | null
	): Promise<boolean>;
}

export interface NameDeps {
	names: NameRepository;
	clock: Clock;
	/** For the stream line a rename writes (docs/dev/02 §2.11). */
	ids: IdGenerator;
}

/** A name edit (§3.4): the three parts and *Shown as*; a part left out stays as it is on record. */
export interface NamePartsEdit {
	firstName?: string | null | undefined;
	lastName?: string | null | undefined;
	nickname?: string | null | undefined;
	/** *Shown as*; blank means follow the parts. */
	displayName?: string | null | undefined;
	/** A maiden or other earlier name, as typed; blank takes it off. Never in the shown name. */
	formerName?: string | null | undefined;
	/** Keep the last name being replaced as the former name (§6). */
	keepFormerName: boolean;
}

/** The one rename by hand, from the name editor and *Sort it out* alike; refuses no parts and no shown name; false when not visible. */
export async function editNameParts(
	deps: NameDeps,
	viewer: Viewer,
	id: string,
	edit: NamePartsEdit,
	/** The editor's language: a nickname in the shown name takes its quote marks (docs/dev/02 §2.2). */
	locale: Locale
): Promise<boolean> {
	const contact = await deps.names.findByIdVisibleTo(viewer, id);
	if (contact === null) return false;

	const { firstName, lastName, nickname, displayName = contact.displayName } = edit;
	const parts = {
		...(firstName !== undefined && { firstName }),
		...(lastName !== undefined && { lastName }),
		...(nickname !== undefined && { nickname })
	};
	const next = withNameEdit(contact, parts, displayName ?? '', locale);
	if (next === null) throw new EmptyContactNameError();
	const replacedLastName = contact.lastName !== null && contact.lastName !== next.lastName;
	// Ticking *Keep … as former name* is the clearer statement, so it wins over the field.
	const typedFormer = edit.formerName === undefined ? contact.formerName : edit.formerName;
	const formerName =
		edit.keepFormerName && replacedLastName ? contact.lastName : typedFormer?.trim() || null;

	const now = deps.clock.now();
	const changed =
		(['displayName', 'firstName', 'lastName', 'nickname'] as const).some(
			(key) => (contact[key] ?? null) !== (next[key] ?? null)
		) || (contact.formerName ?? null) !== formerName;
	// One line on Home per save that changes the name, no more visible than the person is.
	const audit = changed
		? activityRecord(
				deps,
				viewer,
				{
					kind: 'contact.renamed',
					contactId: id,
					from: contact.displayName,
					to: next.displayName,
					visibility: contact.visibility
				},
				now
			)
		: null;
	return deps.names.writeNames(
		viewer,
		[{ id, ...next, formerName, ...noLastNameAfter(next.lastName), updatedAt: now }],
		audit
	);
}
