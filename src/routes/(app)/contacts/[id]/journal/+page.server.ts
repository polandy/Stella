import { error, fail, redirect } from '@sveltejs/kit';
import { requireRemover, requireViewer } from '#lib/server/auth/guards.js';
import * as v from 'valibot';
import { getContact } from '#lib/server/domain/contacts/contacts.js';
import { listContactNamesAmong } from '#lib/server/domain/contacts/contact-names.js';
import { listContacts } from '#lib/server/domain/contacts/directory.js';
import { authorNames } from '#lib/server/domain/household/members.js';
import {
	removeJournalEntry,
	removeUntouchedEntry,
	editJournalEntry,
	listJournalForContact
} from '#lib/server/domain/journal/journal.js';
import {
	addPhotoToOwnEntry,
	removePhotoFromOwnEntry
} from '#lib/server/domain/media/entry-photos.js';
import { InvalidImageError } from '#lib/server/domain/media/journal-photos.js';
import {
	immichPhotosOfEntries,
	linkImmichPhotosToOwnEntry,
	sentImmichAssets,
	unlinkImmichPhotoFromOwnEntry
} from '#lib/server/domain/immich/entry-immich-photos.js';
import { subjectsForAudience, withUnseenSubjects } from '#lib/server/domain/journal/subjects.js';
import { extractMentionIds } from '#lib/mentions/mentions.js';
import { resolveForAudience } from '#lib/server/domain/mentions/resolve-for-audience.js';
import { withNamesakeContext } from '#lib/server/domain/mentions/namesake-context.js';
import { readCommand } from '#lib/server/commands/parse.js';
import { fromFormData } from '#lib/commands/form-data.js';
import { JournalWriteSchema } from '#lib/commands/payloads.js';
import { dispatchCommand } from '#lib/server/domain/commands/dispatch.js';
import { systemClock } from '#lib/server/clock.js';
import { ulidGenerator } from '#lib/server/id.js';

import { recordEdit } from '#lib/server/domain/change-sets/by-hand.js';
import { ACTION_HEADER } from '#lib/undo/submit-action.js';
import type { Actions, PageServerLoad } from './$types';
import { TranslatableError } from '#lib/i18n/translatable.js';
import { say, translator } from '#lib/server/i18n/say.js';
import type { MessageKey } from '#lib/i18n/translate.js';
import { todayFor } from '#lib/dates/today.js';
import { activeTagsFor, journalEntriesFor } from './journal-view';

const PhotoShapeSchema = v.object({ sizeBytes: v.number(), width: v.number(), height: v.number() });
const WrittenSchema = v.pipe(
	v.string(),
	v.parseJson(),
	v.object({
		digest: v.string(),
		photos: v.array(PhotoShapeSchema),
		immichTokens: v.array(v.string())
	})
);

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const viewer = requireViewer(locals);
	// Whether *Remove* shows on someone else's entry turns on the role (docs/dev/03 §3.7).
	const remover = requireRemover(locals);

	const contact = await getContact(locals.services.people.contactDeps, viewer, params.id);
	if (!contact) throw error(404, say(locals, 'errors.contact.notFound')); // never reveal existence

	const [entries, journalPhotos, tags] = await Promise.all([
		listJournalForContact(locals.services.story.journalDeps, viewer, params.id),
		locals.services.media.journalPhotos.listJournalPhotos(viewer, params.id),
		locals.services.story.entryTags.listOnContactVisibleTo(viewer, params.id)
	]);
	// The filter lives in the address, so a tag chip is a link and Back undoes it (docs/dev/02 §2.20.2).
	const activeTags = activeTagsFor(url.searchParams.getAll('tag'), tags);
	// Names for the people the entries are about or mention, not for the whole household.
	const contactNames = await listContactNamesAmong(
		locals.services.people.contactNameDeps,
		viewer,
		entries.flatMap((e) => [...e.subjectIds, ...extractMentionIds(e.body)])
	);

	const nameOfAuthor = await authorNames(locals.services.household.memberDeps, viewer.householdId);
	const immichPhotos = await immichPhotosOfEntries(
		{
			reads: locals.services.media.entryImmichPhotos,
			signer: locals.services.immich?.signer ?? null
		},
		viewer,
		params.id,
		entries.map((e) => e.id)
	);

	return {
		contact: {
			id: contact.id,
			displayName: contact.displayName,
			avatarPhotoId: contact.avatarPhotoId
		},
		today: todayFor(systemClock),
		tags,
		activeTags,
		entries: journalEntriesFor({
			remover,
			contactId: contact.id,
			person: {
				householdId: contact.householdId,
				ownerId: contact.createdBy,
				visibility: contact.visibility
			},
			entries,
			photos: journalPhotos,
			immichPhotos,
			names: contactNames,
			nameOfAuthor,
			tags: activeTags.map((tag) => tag.key)
		})
	};
};

// Only the posted shape: blank text is the use-case's to refuse with its own sentence; a form the page would never post gets the general one.
const EditSchema = v.object({
	id: v.string(),
	title: v.optional(v.pipe(v.string(), v.trim())),
	body: v.string(),
	subjectIds: v.array(v.string()),
	removePhotoIds: v.array(v.string()),
	unlinkImmichAssetIds: v.array(v.string()),
	addedPhotoIds: v.array(v.string()),
	addedAssetIds: v.array(v.string())
});

/** What the journal says when the entry's field `field` did not read. */
function writeProblem(field: string | null): MessageKey {
	if (field === 'body') return 'errors.note.empty';
	if (field === 'entryDate') return 'errors.journal.badDay';
	return 'errors.journal.couldNotSave';
}

export const actions: Actions = {
	save: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		// The contact must be visible to journal about it.
		const contact = await getContact(locals.services.people.contactDeps, viewer, params.id);
		if (!contact) throw error(404, say(locals, 'errors.contact.notFound'));

		// A command (docs/dev/04 §4.11.2) named by the form, so a save kept on the phone after a lost answer is recognised.
		const form = await request.formData();
		const reading = readCommand({
			id: form.get('commandId') || ulidGenerator.next(),
			type: 'journal.write',
			payload: { ...fromFormData(JournalWriteSchema, form), contactId: params.id },
			issuedAt: systemClock.now()
		});
		if (!reading.ok && reading.part === 'payload') {
			return fail(400, { journalError: say(locals, writeProblem(reading.field)) });
		}
		const author = { userId: viewer.id, householdId: viewer.householdId, locale: locals.locale };
		const command = reading.ok ? reading.command : null;
		const written = command
			? await dispatchCommand(locals.services.offline.commandDeps, author, command)
			: null;
		if (!command || written?.status !== 'applied') {
			return fail(400, {
				journalError:
					written?.status === 'refused'
						? written.reason(translator(locals))
						: say(locals, 'errors.journal.couldNotSave')
			});
		}

		// Photos follow the command through the outbox (docs/dev/04 §4.11.2); without JavaScript there are none.
		throw redirect(303, `/contacts/${params.id}/journal`);
	},

	edit: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);
		// Only a page with script shows the toast that offers *Undo* (docs/dev/02 §2.23).
		const isScripted = request.headers.get(ACTION_HEADER) === 'true';

		const form = await request.formData();
		const parsed = v.safeParse(EditSchema, {
			id: form.get('id'),
			title: form.get('title') || undefined,
			body: form.get('body'),
			subjectIds: form.getAll('subjectIds'),
			removePhotoIds: form.getAll('removePhotoIds'),
			unlinkImmichAssetIds: form.getAll('unlinkImmichAssetIds'),
			addedPhotoIds: form.getAll('addedPhotoIds'),
			addedAssetIds: form.getAll('addedAssetIds')
		});
		if (!parsed.success) {
			return fail(400, { journalError: say(locals, 'errors.form.checkAndRetry') });
		}

		// The entry's own visibility scopes the @-picker like `save`; editing never changes day or visibility (docs/dev/02 §2.20).
		const entries = await listJournalForContact(
			locals.services.story.journalDeps,
			viewer,
			params.id
		);
		const entry = entries.find((e) => e.id === parsed.output.id);
		if (!entry || entry.createdBy !== viewer.id) {
			return fail(404, { journalError: say(locals, 'errors.journal.gone') });
		}

		const contacts = await listContacts(locals.services.people.contactDirectoryDeps, viewer);
		const author = {
			userId: viewer.id,
			householdId: viewer.householdId,
			locale: locals.locale,
			defaultVisibility: 'shared' as const
		};

		const write = async () => {
			// A handle that could be several people is asked about, not dropped (docs/dev/02 §2.2.3).
			const resolved = await withNamesakeContext(
				locals.services.people.namesakeContextDeps,
				viewer,
				async () => resolveForAudience(contacts, entry.visibility, parsed.output.body)
			);
			const kept = await editJournalEntry(locals.services.story.journalDeps, author, {
				id: parsed.output.id,
				title: parsed.output.title ?? null,
				body: resolved.body,
				mentionIds: resolved.ids,
				subjectIds: subjectsForAudience(
					contacts,
					entry.visibility,
					parsed.output.subjectIds.length > 0
						? withUnseenSubjects(parsed.output.subjectIds, entry.subjectIds, contacts)
						: entry.subjectIds,
					entry.subjectIds
				)
			});
			if (!kept) return null;
			// Only once the text is saved; a joined entry carries its photos along under `kept`. The files of one that *Undo* can bring back stay until it no longer can.
			const staysOnDisk = isScripted && kept === parsed.output.id;
			for (const photoId of parsed.output.removePhotoIds) {
				const { entries, media } = locals.services.media.entryPhotoDeps;
				if (staysOnDisk) await entries.deleteOwnEntryPhoto(viewer.id, kept, photoId);
				else
					await removePhotoFromOwnEntry({ entries, media }, viewer.id, { entryId: kept, photoId });
			}
			for (const assetId of parsed.output.unlinkImmichAssetIds) {
				const deps = { entries: locals.services.media.ownEntryImmichPhotos };
				await unlinkImmichPhotoFromOwnEntry(deps, viewer.id, { entryId: kept, assetId });
			}
			return kept;
		};

		let kept: string | null;
		let changeSetId: string | null = null;
		try {
			if (isScripted) {
				const { id: entryId, addedPhotoIds, addedAssetIds } = parsed.output;
				const edited = { contactId: params.id, entryId, addedPhotoIds, addedAssetIds };
				const { changeSetDeps } = locals.services.changeSets;
				({ entryId: kept, changeSetId } = await recordEdit(changeSetDeps, author, edited, write));
			} else kept = await write();
		} catch (err) {
			if (!(err instanceof TranslatableError)) throw err;
			return fail(400, { journalError: err.phrase(translator(locals)) });
		}
		if (!kept) {
			return fail(404, { journalError: say(locals, 'errors.journal.gone') });
		}
		if (isScripted) return { changeSetId };
		throw redirect(303, `/contacts/${params.id}/journal`);
	},

	/** Immich references on an own entry being edited (ADR-132), named by signed tokens; the editor sends its edit after. */
	linkImmichPhotos: async ({ request, locals }) => {
		const viewer = requireViewer(locals);
		const form = await request.formData();
		const id = form.get('id');
		const tokens = form.getAll('tokens');
		if (typeof id !== 'string' || !tokens.every((t) => typeof t === 'string')) {
			return fail(400, { journalError: say(locals, 'errors.form.checkAndRetry') });
		}
		const outcome = await linkImmichPhotosToOwnEntry(
			locals.services.immich?.entryImmichPhotoDeps ?? null,
			viewer,
			{ entryId: id, tokens }
		);
		if (outcome === 'notConfigured') {
			return fail(409, { journalError: say(locals, 'errors.photo.immichNotConnected') });
		}
		// A token from a picker left open too long reads as expired: reloading lists it afresh.
		if (outcome === 'invalid') {
			return fail(400, { journalError: say(locals, 'errors.photo.fromImmichGone') });
		}
		if (outcome === 'gone') return fail(404, { journalError: say(locals, 'errors.journal.gone') });
		return { linked: tokens.length };
	},

	/** One photo on an own entry being edited, processed in the browser; the editor sends its edit after (docs/dev/02 §2.20). */
	addPhoto: async ({ request, locals }) => {
		const viewer = requireViewer(locals);
		const form = await request.formData();
		const id = form.get('id');
		const image = form.get('image');
		const thumb = form.get('thumb');
		const takenAt = form.get('takenAt');
		if (typeof id !== 'string' || !(image instanceof File) || !(thumb instanceof File)) {
			return fail(400, { journalError: say(locals, 'errors.form.checkAndRetry') });
		}
		let photoId: string | null;
		try {
			photoId = await addPhotoToOwnEntry(
				locals.services.media.entryPhotoDeps,
				{ userId: viewer.id, householdId: viewer.householdId },
				{
					entryId: id,
					upload: {
						image: new Uint8Array(await image.arrayBuffer()),
						thumb: new Uint8Array(await thumb.arrayBuffer()),
						width: Number(form.get('width')),
						height: Number(form.get('height')),
						takenAt: typeof takenAt === 'string' && takenAt !== '' ? takenAt : null
					}
				}
			);
		} catch (err) {
			if (!(err instanceof InvalidImageError)) throw err;
			return fail(400, { journalError: err.phrase(translator(locals)) });
		}
		if (!photoId) return fail(404, { journalError: say(locals, 'errors.journal.gone') });
		return { photoId };
	},

	delete: async ({ request, params, locals }) => {
		const remover = requireRemover(locals);

		const form = await request.formData();
		const id = form.get('id');
		if (typeof id !== 'string') {
			return fail(400, { journalError: say(locals, 'errors.form.checkAndRetry') });
		}

		const deps = locals.services.story.journalDeps;
		// Sent by the composer's undo (docs/dev/02 §2.28.1): only an entry that holds no more goes.
		const written = form.get('written');
		if (written !== null) {
			const parsed = v.safeParse(WrittenSchema, written);
			if (!parsed.success) {
				return fail(400, { journalError: say(locals, 'errors.form.checkAndRetry') });
			}
			const { digest, photos, immichTokens } = parsed.output;
			const signer = locals.services.immich?.signer ?? null;
			const assets = await sentImmichAssets(signer, remover, immichTokens);
			const immichAssetIds = typeof assets === 'string' ? [] : assets;
			const was = { digest, photos, immichAssetIds };
			const outcome = await removeUntouchedEntry(deps, remover, id, was);
			if (outcome === 'changed') return fail(409, { kept: true });
			if (outcome === 'gone')
				return fail(404, { journalError: say(locals, 'errors.journal.gone') });
			throw redirect(303, `/contacts/${params.id}/journal`);
		}

		const deleted = await removeJournalEntry(deps, remover, id);
		// Gone meanwhile or not theirs to remove: said alike, so a foreign id reveals nothing.
		if (!deleted) return fail(404, { journalError: say(locals, 'errors.journal.gone') });
		throw redirect(303, `/contacts/${params.id}/journal`);
	}
};
