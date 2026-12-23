import { dispatchCommand } from '#lib/server/domain/commands/dispatch.js';
import { readCommand } from '#lib/server/commands/parse.js';
import { fromFormData } from '#lib/commands/form-data.js';
import {
	FieldAddSchema,
	FieldEditSchema,
	FieldRemoveSchema
} from '#lib/commands/person-payloads.js';
import { ulidGenerator } from '#lib/server/id.js';
import { systemClock } from '#lib/server/clock.js';
import { error, fail, redirect } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/auth/guards.js';
import { ContactFieldGoneError } from '#lib/server/domain/contact-fields/contact-fields.js';
import { getContact } from '#lib/server/domain/contacts/contacts.js';
import { ContactGoneError } from '#lib/server/domain/contacts/require-visible.js';
import { say, translator } from '#lib/server/i18n/say.js';
import { applyCommandFromForm, type CommandFormEdge } from '../../../_shared/command-form';
import type { Actions } from '../$types';

/** A blank value is the member's mistake; a person or a field gone meanwhile is a page not found. */
const FIELD_FORM: CommandFormEdge = {
	fieldErrors: { value: 'errors.field.needValue' },
	couldNotSave: 'errors.field.couldNotAdd',
	isGone: (err) => err instanceof ContactGoneError || err instanceof ContactFieldGoneError
};

/** The profile card's ways to reach someone (docs/dev/02 §2.2). */
export const fieldActions = {
	addField: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		const form = await request.formData();
		const reading = readCommand({
			id: form.get('commandId') || ulidGenerator.next(),
			type: 'field.add',
			payload: { ...fromFormData(FieldAddSchema, form), contactId: params.id },
			issuedAt: systemClock.now()
		});
		if (!reading.ok && reading.part === 'payload') {
			return fail(400, { fieldError: say(locals, 'errors.field.needKindAndValue') });
		}

		const contact = await getContact(locals.services.people.contactDeps, viewer, params.id);
		if (!contact) throw error(404, say(locals, 'errors.contact.notFound'));

		const outcome = reading.ok
			? await dispatchCommand(
					locals.services.offline.commandDeps,
					{ userId: viewer.id, householdId: viewer.householdId, locale: locals.locale },
					reading.command
				)
			: null;
		if (outcome?.status !== 'applied') {
			return fail(400, {
				fieldError:
					outcome?.status === 'refused'
						? outcome.reason(translator(locals))
						: say(locals, 'errors.field.couldNotAdd')
			});
		}

		throw redirect(303, `/contacts/${params.id}`);
	},

	// A change waits for Stella (docs/dev/02 §2.18), so Save here needs a connection.
	editField: async ({ request, params, locals }) => {
		const form = await request.formData();
		const { label, ...change } = fromFormData(FieldEditSchema, form);
		return applyCommandFromForm(
			locals,
			form,
			'field.edit',
			{ ...change, label: label ?? null },
			FIELD_FORM,
			{ contactId: params.id, back: `/contacts/${params.id}` },
			(message, status) => {
				if (status === 404) throw error(404, message);
				return fail(400, { fieldError: message });
			}
		);
	},

	removeField: async ({ request, params, locals }) => {
		const form = await request.formData();
		return applyCommandFromForm(
			locals,
			form,
			'field.remove',
			fromFormData(FieldRemoveSchema, form),
			FIELD_FORM,
			{ contactId: params.id, back: `/contacts/${params.id}` },
			(message, status) => {
				if (status === 404) throw error(404, message);
				return fail(400, {});
			}
		);
	}
} satisfies Actions;
