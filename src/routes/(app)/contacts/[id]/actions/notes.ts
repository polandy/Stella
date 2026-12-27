import { dispatchCommand } from '#lib/server/domain/commands/dispatch.js';
import { readCommand } from '#lib/server/commands/parse.js';
import { fromFormData } from '#lib/commands/form-data.js';
import { NoteAddSchema } from '#lib/commands/payloads.js';
import { ulidGenerator } from '#lib/server/id.js';
import { systemClock } from '#lib/server/clock.js';
import { error, fail, redirect } from '@sveltejs/kit';
import { requireRemover, requireViewer } from '#lib/server/auth/guards.js';
import { getContact } from '#lib/server/domain/contacts/contacts.js';
import { say, translator } from '#lib/server/i18n/say.js';
import { NoteGoneError } from '#lib/server/domain/notes/notes.js';
import { applyCommandFromForm, type CommandFormEdge } from '../../../_shared/command-form';
import type { Actions } from '../$types';

/** An empty body says so; a note gone or not theirs is a 404. */
const EDIT_FORM: CommandFormEdge = {
	fieldErrors: { body: 'errors.note.empty' },
	couldNotSave: 'errors.note.couldNotSave',
	isGone: (err) => err instanceof NoteGoneError
};

/** The notes card (docs/dev/02 §2.5). */
export const noteActions = {
	addNote: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		// A command (docs/dev/04 §4.11.2) named by the form, so a save kept on the phone after a lost answer is recognised again.
		const form = await request.formData();
		const reading = readCommand({
			id: form.get('commandId') || ulidGenerator.next(),
			type: 'note.add',
			payload: { ...fromFormData(NoteAddSchema, form), contactId: params.id },
			issuedAt: systemClock.now()
		});
		if (!reading.ok) {
			return fail(400, {
				noteError: say(
					locals,
					reading.part === 'payload' ? 'errors.note.empty' : 'errors.command.malformed'
				)
			});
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
				noteError:
					outcome.status === 'refused'
						? outcome.reason(translator(locals))
						: say(locals, 'errors.note.couldNotSave')
			});
		}

		throw redirect(303, `/contacts/${params.id}`);
	},

	// A command that waits for a connection: the author-only right is checked when the edit lands; gone and not-theirs are said alike.
	editNote: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);
		const contact = await getContact(locals.services.people.contactDeps, viewer, params.id);
		if (!contact) throw error(404, say(locals, 'errors.contact.notFound'));
		const form = await request.formData();
		const id = form.get('id');
		if (typeof id !== 'string') {
			return fail(400, { noteError: say(locals, 'errors.form.checkAndRetry') });
		}
		const visibility = form.get('visibility');
		return applyCommandFromForm(
			locals,
			form,
			'note.edit',
			{
				noteId: id,
				title: form.get('title'),
				body: form.get('body'),
				// An older page without the choice leaves the note as it is.
				...(visibility === 'private' || visibility === 'shared' ? { visibility } : {})
			},
			EDIT_FORM,
			{ contactId: params.id, back: `/contacts/${params.id}` },
			(message, status) => fail(status, { noteError: message })
		);
	},

	// Held for the undo window (docs/dev/02 §2.23); a command, so a change set can take it back, and its author-or-admin right is checked when it happens.
	removeNote: async ({ request, params, locals }) => {
		const remover = requireRemover(locals);

		const form = await request.formData();
		const id = form.get('id');
		if (typeof id !== 'string') return fail(400, {});

		const contact = await getContact(locals.services.people.contactDeps, remover, params.id);
		if (!contact) throw error(404, say(locals, 'errors.contact.notFound'));

		const reading = readCommand({
			id: form.get('commandId') || ulidGenerator.next(),
			type: 'note.remove',
			payload: { contactId: params.id, noteId: id },
			issuedAt: systemClock.now()
		});
		if (!reading.ok) return fail(400, { noteError: say(locals, 'errors.command.malformed') });
		const actor = {
			userId: remover.id,
			householdId: remover.householdId,
			locale: locals.locale,
			isAdmin: remover.isAdmin
		};
		const outcome = await dispatchCommand(
			locals.services.offline.commandDeps,
			actor,
			reading.command
		);
		// Gone meanwhile or not theirs to remove: said alike, so a foreign id reveals nothing.
		if (outcome.status === 'refused')
			return fail(404, { noteError: outcome.reason(translator(locals)) });
		if (outcome.status !== 'applied')
			return fail(400, { noteError: say(locals, 'errors.note.couldNotSave') });
		throw redirect(303, `/contacts/${params.id}`);
	}
} satisfies Actions;
