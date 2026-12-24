import { phrase } from '../../../i18n/phrase';
import { TranslatableError } from '../../../i18n/translatable';
import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { ContactLookup } from '../contacts/contacts';
import { requireVisibleContact } from '../contacts/require-visible';

// Who was put on an occasion's gift list by hand, or taken off it (docs/dev/02 §2.25.18): household data, seen only as far as its person is.

export type ListedOccasion = 'christmas';

export interface OccasionEntry {
	contactId: string;
	onList: boolean;
}

/** Port the domain owns; it knows no viewer, so the use-cases check each person. */
export interface OccasionListStore {
	entries(householdId: string, occasion: ListedOccasion): Promise<OccasionEntry[]>;
	/** Writes the person's one entry, replacing any. */
	set(
		householdId: string,
		occasion: ListedOccasion,
		contactId: string,
		onList: boolean,
		at: number
	): Promise<void>;
	clear(householdId: string, occasion: ListedOccasion, contactId: string): Promise<void>;
}

export interface OccasionListDeps {
	occasionList: OccasionListStore;
	contacts: ContactLookup;
	clock: Clock;
}

export interface OccasionPersonInput {
	occasion: string;
	contactId: string;
}

export class UnknownOccasionError extends TranslatableError {
	constructor() {
		super(phrase('gifts.occasionList.unknownOccasion'), 'UnknownOccasionError');
	}
}

function listedOccasion(occasion: string): ListedOccasion {
	if (occasion !== 'christmas') throw new UnknownOccasionError();
	return occasion;
}

/** The occasion, once the list exists and the viewer may see the person. */
async function writable(
	deps: OccasionListDeps,
	viewer: Viewer,
	{ occasion, contactId }: OccasionPersonInput
): Promise<ListedOccasion> {
	const listed = listedOccasion(occasion);
	const actor = { userId: viewer.id, householdId: viewer.householdId };
	await requireVisibleContact(deps.contacts, actor, contactId);
	return listed;
}

async function write(
	deps: OccasionListDeps,
	viewer: Viewer,
	input: OccasionPersonInput,
	onList: boolean
): Promise<void> {
	const occasion = await writable(deps, viewer, input);
	const at = deps.clock.now();
	await deps.occasionList.set(viewer.householdId, occasion, input.contactId, onList, at);
}

/** The entries for people the viewer may see, archived people left out. */
export async function listOccasionEntries(
	deps: OccasionListDeps,
	viewer: Viewer,
	occasion: string
): Promise<OccasionEntry[]> {
	const entries = await deps.occasionList.entries(viewer.householdId, listedOccasion(occasion));
	const people = await Promise.all(
		entries.map((entry) => deps.contacts.findByIdVisibleTo(viewer, entry.contactId))
	);
	return entries.filter((_entry, i) => people[i]?.archivedAt === null);
}

export function putOnOccasionList(
	deps: OccasionListDeps,
	viewer: Viewer,
	input: OccasionPersonInput
): Promise<void> {
	return write(deps, viewer, input, true);
}

export function takeOffOccasionList(
	deps: OccasionListDeps,
	viewer: Viewer,
	input: OccasionPersonInput
): Promise<void> {
	return write(deps, viewer, input, false);
}

/** Back to no entry: the undo of both. */
export async function clearOccasionEntry(
	deps: OccasionListDeps,
	viewer: Viewer,
	input: OccasionPersonInput
): Promise<void> {
	const occasion = await writable(deps, viewer, input);
	await deps.occasionList.clear(viewer.householdId, occasion, input.contactId);
}
