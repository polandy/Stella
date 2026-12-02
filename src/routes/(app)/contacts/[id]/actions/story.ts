import { dispatchCommand } from '#lib/server/domain/commands/dispatch.js';
import { readCommand } from '#lib/server/commands/parse.js';
import { fromFormData } from '#lib/commands/form-data.js';
import { InteractionLogSchema } from '#lib/commands/payloads.js';
import { ulidGenerator } from '#lib/server/id.js';
import { systemClock } from '#lib/server/clock.js';
import { error, fail, redirect } from '@sveltejs/kit';
import { requireRemover, requireViewer } from '#lib/server/auth/guards.js';
import { getContact } from '#lib/server/domain/contacts/contacts.js';
import { editInteraction } from '#lib/server/domain/interactions/edit-interaction.js';
import { removeInteraction } from '#lib/server/domain/interactions/interactions.js';
import { TranslatableError } from '#lib/i18n/translatable.js';
import { isInteractionKind } from '#lib/story/interaction-kinds.js';
import { removeJournalEntry } from '#lib/server/domain/journal/journal.js';
import { contactSectionPath } from '#lib/people/sections.js';
import { say, translator } from '#lib/server/i18n/say.js';
import type { Actions } from '../$types';

/** The story card: touchpoints logged and corrected, and entries taken back (docs/dev/02 §2.23). */
export const storyActions = {
	logInteraction: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		// A command (docs/dev/04 §4.11.2) named by the form, so one kept on the phone after a lost answer is recognised; `participants` one field each.
		const form = await request.formData();
		const reading = readCommand({
			id: form.get('commandId') || ulidGenerator.next(),
			type: 'interaction.log',
			payload: {
				...fromFormData(InteractionLogSchema, form),
				participantIds: form.getAll('participants').filter((p) => typeof p === 'string'),
				contactId: params.id
			},
			issuedAt: systemClock.now()
		});
		if (!reading.ok) {
			return fail(400, { interactionError: say(locals, 'errors.interaction.needKindAndDay') });
		}
		const { command } = reading;
		const author = {
			userId: viewer.id,
			householdId: viewer.householdId,
			locale: locals.locale
		};
		const outcome = await dispatchCommand(locals.services.offline.commandDeps, author, command);
		if (outcome.status !== 'applied') {
			return fail(400, {
				interactionError:
					outcome.status === 'refused'
						? outcome.reason(translator(locals))
						: say(locals, 'errors.interaction.couldNotLog')
			});
		}

		// The timeline owns its paged list, so the reload must say where it came from, or the reader lands at the top.
		throw redirect(303, contactSectionPath(params.id, 'story'));
	},

	// Not a command: it waits for a connection, so the author-only right is checked when the edit lands; gone and not-theirs are said alike.
	editInteraction: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		const form = await request.formData();
		const id = form.get('id');
		if (typeof id !== 'string') {
			return fail(400, { interactionError: say(locals, 'errors.form.checkAndRetry') });
		}
		const kind = String(form.get('kind') ?? '');
		const happenedAt = String(form.get('happenedAt') ?? '');
		if (!isInteractionKind(kind) || !happenedAt) {
			return fail(400, { interactionError: say(locals, 'errors.interaction.needKindAndDay') });
		}

		const contact = await getContact(locals.services.people.contactDeps, viewer, params.id);
		if (!contact) throw error(404, say(locals, 'errors.contact.notFound'));

		let edited: boolean;
		try {
			edited = await editInteraction(
				{
					...locals.services.story.interactionDeps,
					contactNames: locals.services.people.contactNames
				},
				{ userId: viewer.id, householdId: viewer.householdId },
				{
					id,
					kind,
					happenedAt,
					title: String(form.get('title') ?? ''),
					description: String(form.get('description') ?? ''),
					participantIds: form.getAll('participants').filter((p) => typeof p === 'string')
				}
			);
		} catch (err) {
			if (!(err instanceof TranslatableError)) throw err;
			return fail(400, { interactionError: err.phrase(translator(locals)) });
		}
		if (!edited) return fail(404, { interactionError: say(locals, 'errors.interaction.gone') });
		throw redirect(303, contactSectionPath(params.id, 'story'));
	},

	removeInteraction: async ({ request, params, locals }) => {
		const remover = requireRemover(locals);

		const form = await request.formData();
		const interactionId = form.get('id');
		if (typeof interactionId !== 'string') return fail(400, {});

		const contact = await getContact(locals.services.people.contactDeps, remover, params.id);
		if (!contact) throw error(404, say(locals, 'errors.contact.notFound'));

		const removed = await removeInteraction(
			locals.services.story.interactionDeps,
			remover,
			interactionId
		);
		// Gone or not theirs: said alike, so a foreign id reveals nothing; a held remove reads the 404 as done (docs/dev/02 §2.23).
		if (!removed) return fail(404, { interactionError: say(locals, 'errors.interaction.gone') });
		throw redirect(303, `/contacts/${params.id}`);
	},

	// The story shows journal entries too, so they can be removed from here.
	removeJournalEntry: async ({ request, params, locals }) => {
		const remover = requireRemover(locals);

		const form = await request.formData();
		const id = form.get('id');
		if (typeof id !== 'string') return fail(400, {});

		const contact = await getContact(locals.services.people.contactDeps, remover, params.id);
		if (!contact) throw error(404, say(locals, 'errors.contact.notFound'));

		const removed = await removeJournalEntry(locals.services.story.journalDeps, remover, id);
		if (!removed) return fail(404, { interactionError: say(locals, 'errors.journal.gone') });
		throw redirect(303, `/contacts/${params.id}`);
	}
} satisfies Actions;
