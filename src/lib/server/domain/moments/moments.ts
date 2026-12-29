import type { Locale } from '../../../i18n/locales';
import { TranslatableError } from '../../../i18n/translatable';
import { phrase } from '../../../i18n/phrase';
import type { Visibility, Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import type { UnitOfWork } from '../unit-of-work';
import { newPersonMentionId, type MomentNewPerson } from '../../../commands/commands';
import {
	extractHandles,
	mentionKey,
	mentionToken,
	mentionsOtherThan
} from '../../../mentions/mentions';
import { resolveForAudience } from '../mentions/resolve-for-audience';
import { createContact } from '../contacts/create-contact';
import type { ContactRepository } from '../contacts/contacts';
import type { ContactDirectoryReads } from '../contacts/directory';
import { requireVisibleContact } from '../contacts/require-visible';
import { isWholeDay } from '../../../dates/calendar';
import {
	addToJournalDay,
	entryDigest,
	InvalidJournalDayError,
	type JournalAuthor,
	type JournalRepository
} from '../journal/journal';
import { subjectsForAudience } from '../journal/subjects';
import type { KinshipGraphReads } from '../relationships/suggestion-review';
import { firstWithoutTie } from '../relationships/tie-between';

// A moment is a journal entry (docs/dev/02 §2.22.1, §2.20.3): it lands on the anchor (the page's person, else the first mention) and each chip subject; other `@`s are mentions, naming an anchor or subject is none.

export interface CaptureMomentInput {
	/** Markdown body with typed `@Handle`s and/or canonical mention tokens. */
	body: string;
	/** ISO `YYYY-MM-DD` day the moment is about. */
	entryDate: string;
	visibility: Visibility;
	/** Created only if the body mentions them: by `@{contact:new:<key>}`, or by `@Handle` when an older build queued a bare name. */
	newPeople: (string | MomentNewPerson)[];
	/** The person whose page it was written on; absent, the first person mentioned. */
	anchorId?: string | null;
	/** Further people it is about, beside the anchor (§2.20.3). */
	subjectIds?: readonly string[];
}

export interface CaptureMomentDeps {
	contacts: ContactRepository;
	/** Whom a handle can name — read again after the moment's new people are created. */
	directory: Pick<ContactDirectoryReads, 'listVisibleTo'>;
	journal: JournalRepository;
	/** Who is linked already, so only a new pair is offered for linking. */
	kinship: KinshipGraphReads;
	uow: UnitOfWork;
	ids: IdGenerator;
	clock: Clock;
}

export interface CapturedMoment {
	entryId: string;
	/** The contact whose journal the moment landed in (first mention). */
	anchorContactId: string;
	/** The other people referenced, in first-seen order. */
	mentionedContactIds: string[];
	createdContactIds: string[];
	/** Digest of the text and people this capture wrote, for its undo (docs/dev/02 §2.28.1). */
	writtenDigest?: string;
	/** The Immich photos this save refers to, kept on its receipt; absent when it joined a day's text. */
	immichAssetIds?: string[];
	/** The change set that takes this save back (docs/dev/02 §2.23); absent without one. */
	changeSetId?: string;
	/** The anchor and the first person mentioned the writer sees no tie between, offered for linking (§2.22.1), or null. */
	linkSuggestion: [string, string] | null;
}

/** Thrown when a moment references nobody — a moment needs at least one person. */
export class MomentNeedsPersonError extends TranslatableError {
	constructor() {
		super(phrase('errors.moment.needsPerson'), 'MomentNeedsPersonError');
	}
}

/** Creates the queued people the body mentions, resolves handles against the audience, saves on the anchor and links the rest; a person created inline takes the moment's visibility. */
export function captureMoment(
	deps: CaptureMomentDeps,
	author: JournalAuthor & { locale: Locale },
	input: CaptureMomentInput
): Promise<CapturedMoment> {
	return deps.uow.run(() => captureInOne(deps, author, input));
}

async function captureInOne(
	deps: CaptureMomentDeps,
	author: JournalAuthor & { locale: Locale },
	input: CaptureMomentInput
): Promise<CapturedMoment> {
	const body = input.body.trim();
	if (body.length === 0) throw new MomentNeedsPersonError();
	if (!isWholeDay(input.entryDate)) throw new InvalidJournalDayError();
	const viewer: Viewer = { id: author.userId, householdId: author.householdId };
	// Checked before anyone is created, so a refused moment leaves the household as it was.
	if (input.anchorId) await requireVisibleContact(deps.contacts, author, input.anchorId);

	const visible = await deps.directory.listVisibleTo(viewer);
	// A handle that is two people is asked about before anyone is created.
	resolveForAudience(visible, input.visibility, body);
	// The anchor is bounded by its own visibility, as on its journal page; a chip by the audience.
	const furtherSubjectIds = input.subjectIds?.length
		? subjectsForAudience(visible, input.visibility, input.subjectIds)
		: [];

	const mentionedKeys = new Set(extractHandles(body).map(mentionKey));
	const existingKeys = new Set(visible.map((c) => mentionKey(c.displayName)));

	const createdContactIds: string[] = [];
	const creator = {
		userId: author.userId,
		householdId: author.householdId,
		defaultVisibility: input.visibility,
		locale: author.locale
	};
	const contactDeps = { contacts: deps.contacts, ids: deps.ids, clock: deps.clock };

	// A person created with what tells them apart is matched by placeholder, never by name: a second Thomas is welcome (docs/dev/02 §2.2.3).
	let written = body;
	for (const person of input.newPeople) {
		if (typeof person === 'string') continue;
		const placeholder = mentionToken(newPersonMentionId(person.key));
		if (!written.includes(placeholder)) continue;
		const id = await createContact(contactDeps, creator, {
			firstName: person.firstName,
			lastName: person.lastName,
			description: person.description,
			visibility: input.visibility
		});
		createdContactIds.push(id);
		written = written.replaceAll(placeholder, mentionToken(id));
	}

	// Create only queued names that are both mentioned and not already someone visible.
	const queued = new Set<string>();
	for (const name of input.newPeople) {
		if (typeof name !== 'string') continue;
		const key = mentionKey(name);
		if (!key || queued.has(key) || existingKeys.has(key) || !mentionedKeys.has(key)) continue;
		queued.add(key);
		createdContactIds.push(
			await createContact(contactDeps, creator, {
				displayName: name.trim(),
				visibility: input.visibility
			})
		);
	}

	const resolved = resolveForAudience(
		await deps.directory.listVisibleTo(viewer),
		input.visibility,
		written
	);
	const anchored = anchorAndMentions(resolved.ids, input.anchorId);
	const { anchorContactId } = anchored;
	const mentionedContactIds = mentionsOtherThan(anchored.mentionedContactIds, furtherSubjectIds);
	// A moment is an addition (§2.20): a day slot that already holds an entry gets it appended.
	const entryId = await addToJournalDay(
		{ journal: deps.journal, uow: deps.uow, ids: deps.ids, clock: deps.clock },
		author,
		{
			contactId: anchorContactId,
			furtherSubjectIds,
			entryDate: input.entryDate,
			visibility: input.visibility,
			title: null,
			body: resolved.body,
			mentionIds: mentionedContactIds
		}
	);

	const unlinkedId = await firstWithoutTie(
		deps.kinship,
		viewer,
		anchorContactId,
		mentionedContactIds
	);
	return {
		entryId,
		anchorContactId,
		mentionedContactIds,
		createdContactIds,
		writtenDigest: entryDigest(resolved.body.trim(), [anchorContactId, ...furtherSubjectIds]),
		linkSuggestion: unlinkedId ? [anchorContactId, unlinkedId] : null
	};
}

/** Whose journal a moment lands in, and whom it mentions beside them. */
function anchorAndMentions(
	ids: string[],
	anchorId: string | null | undefined
): { anchorContactId: string; mentionedContactIds: string[] } {
	if (anchorId)
		return { anchorContactId: anchorId, mentionedContactIds: mentionsOtherThan(ids, [anchorId]) };
	const [anchorContactId, ...mentionedContactIds] = ids;
	if (!anchorContactId) throw new MomentNeedsPersonError();
	return { anchorContactId, mentionedContactIds };
}
