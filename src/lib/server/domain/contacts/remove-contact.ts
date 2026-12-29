import type { Logger } from '../../log/logger';
import { deleteLeftFiles } from '../left-files';
import {
	canDeleteContact,
	canMergeContacts,
	type Remover,
	type Viewer
} from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import { phrase } from '../../../i18n/phrase';
import { TranslatableError } from '../../../i18n/translatable';
import {
	countsValue,
	type PersonStanding,
	type RecordCounts
} from '../../../commands/record-counts';
import { activityRecord } from '../activity/activity';
import type { ContactRepository } from './contacts';
import {
	MergeRevealsPrivateError,
	MergeWouldHideRecordsError,
	mergeKeepsRecordsInView,
	mergeRevealsPrivate
} from './merge-plan';
import { mergeProfiles } from './merge-profile';
import { ContactGoneError } from './require-visible';

// What hangs off a contact goes by ON DELETE CASCADE; only photo bytes are unlinked here, through a port, so `contacts` knows nothing of `media` (ADR-121).

/** A member's own person whose gift in a surprise keeps the others from them (docs/dev/02 §2.25.11). */
export class DeleteRevealsSurpriseError extends TranslatableError {
	constructor() {
		super(phrase('errors.contact.surpriseStays'), 'DeleteRevealsSurpriseError');
	}
}

/** Where a deleted person's photo files are unlinked; the media store fulfils it. */
export interface PhotoFileCascade {
	delete(path: string): Promise<void>;
}

/** Deleting a person also unlinks the bytes of their photos (docs/dev/02 §2.2). */
export interface DeleteContactDeps {
	contacts: Pick<ContactRepository, 'findByIdVisibleTo' | 'deleteDeletableBy'>;
	photoFiles: PhotoFileCascade;
	ids: IdGenerator;
	clock: Clock;
	log: Pick<Logger, 'error'>;
}

/** Merging reads both records, then moves and logs everything in the repository's one write. */
export interface MergeContactDeps {
	contacts: Pick<ContactRepository, 'readForMerge' | 'mergeMergeableBy'>;
	ids: IdGenerator;
	clock: Clock;
}

/** Reads the standing of each of `ids` the viewer sees, by id. */
export interface PersonStandingReads {
	standingsOf(viewer: Viewer, ids: readonly string[]): Promise<Record<string, PersonStanding>>;
}

/** The counts a preview showed are no longer the ones on record, so nothing was done. */
export class CountsChangedError extends TranslatableError {
	constructor(readonly counts: RecordCounts) {
		super(phrase('assistant.changedMeanwhile'), 'CountsChangedError');
	}
}

/** The merge was refused: one of the two is out of reach, or the member is no admin. */
export class MergeFailedError extends TranslatableError {
	constructor() {
		super(phrase('errors.merge.failed'), 'MergeFailedError');
	}
}

/** Refuses when `shown` is not what stands on the person now; without `shown` nothing is compared. */
async function requireCounted(
	{ standings }: { standings: PersonStandingReads },
	viewer: Viewer,
	id: string,
	shown: RecordCounts | undefined
): Promise<void> {
	if (!shown) return;
	const standing = (await standings.standingsOf(viewer, [id]))[id];
	if (!standing) throw new ContactGoneError();
	if (countsValue(standing.counts) !== countsValue(shown))
		throw new CountsChangedError(standing.counts);
}

/** `deleteContact` as the command applies it: compared with what the member was shown, refused when it did nothing. */
export async function removeCounted(
	deps: DeleteContactDeps & { standings: PersonStandingReads },
	remover: Remover,
	{ contactId, counts }: { contactId: string; counts?: RecordCounts | undefined }
): Promise<void> {
	await requireCounted(deps, remover, contactId, counts);
	if (!(await deleteContact(deps, remover, contactId))) throw new ContactGoneError();
}

/** `mergeContacts` as the command applies it, the counts being the merged person's. */
export async function mergeCounted(
	deps: MergeContactDeps & { standings: PersonStandingReads },
	remover: Remover,
	merge: {
		contactId: string;
		mergedId: string;
		confirmReveal: boolean;
		counts?: RecordCounts | undefined;
	}
): Promise<void> {
	const { contactId, mergedId, confirmReveal, counts } = merge;
	await requireCounted(deps, remover, mergedId, counts);
	if (!(await mergeContacts(deps, remover, contactId, mergedId, confirmReveal)))
		throw new MergeFailedError();
}

/** Takes back a person a change set added (docs/dev/02 §2.28.5). */
export interface AddedPersonStore {
	/** Deletes the viewer's own person only while nothing hangs on them; false leaves them. */
	deleteUntouched(viewer: Viewer, id: string): Promise<boolean>;
}

/** Deletes a person for good, admin only; the bytes go after the row, as a left-over file is the harmless way this can fail. */
export async function deleteContact(
	deps: DeleteContactDeps,
	remover: Remover,
	id: string
): Promise<boolean> {
	const contact = await deps.contacts.findByIdVisibleTo(remover, id);
	if (contact === null) return false;
	const access = {
		householdId: contact.householdId,
		ownerId: contact.createdBy,
		visibility: contact.visibility
	};
	if (!canDeleteContact(remover, access)) return false;

	const files = await deps.contacts.deleteDeletableBy(
		remover,
		id,
		activityRecord(deps, remover, {
			kind: 'contact.deleted',
			contactId: id,
			displayName: contact.displayName,
			visibility: contact.visibility
		})
	);
	if (files === null) return false;

	await deleteLeftFiles(
		{ media: deps.photoFiles, log: deps.log },
		files.flatMap((file) => [file.filePath, file.thumbPath])
	);
	return true;
}

/** Merges one person into another, admin only; throws `MergeWouldHideRecordsError` for a shared record merged into a private survivor, and `MergeRevealsPrivateError` for a private one merged into a shared survivor until `confirmReveal`. */
export async function mergeContacts(
	deps: MergeContactDeps,
	remover: Remover,
	keepId: string,
	mergedId: string,
	confirmReveal = false
): Promise<boolean> {
	if (keepId === mergedId) return false;

	const pair = await deps.contacts.readForMerge(remover, keepId, mergedId);
	if (pair === null) return false;
	if (!canMergeContacts(remover, pair.keep.access, pair.mergedAway.access)) return false;
	const keepVisibility = pair.keep.access.visibility;
	if (!mergeKeepsRecordsInView(keepVisibility, pair.mergedAway.access.visibility)) {
		throw new MergeWouldHideRecordsError(pair.keep.displayName, pair.mergedAway.displayName);
	}

	const revealsPrivate = mergeRevealsPrivate(keepVisibility, pair.mergedAway.access.visibility);
	if (revealsPrivate && !confirmReveal) {
		throw new MergeRevealsPrivateError(pair.keep.displayName, pair.mergedAway.displayName);
	}

	const now = deps.clock.now();
	return deps.contacts.mergeMergeableBy(
		remover,
		keepId,
		mergedId,
		mergeProfiles(pair.keep.profile, pair.mergedAway.profile),
		activityRecord(
			deps,
			remover,
			{
				kind: 'contact.merged',
				keepId,
				mergedAwayId: mergedId,
				keep: pair.keep.displayName,
				// A private name must not reach a shared log row.
				mergedAway: revealsPrivate ? null : pair.mergedAway.displayName,
				visibility: keepVisibility
			},
			now
		),
		now
	);
}
