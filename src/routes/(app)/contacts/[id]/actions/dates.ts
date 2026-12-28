import { dispatchCommand } from '#lib/server/domain/commands/dispatch.js';
import { readCommand } from '#lib/server/commands/parse.js';
import { fromFormData } from '#lib/commands/form-data.js';
import { DateAddSchema, DateRemoveSchema } from '#lib/commands/person-payloads.js';
import { ulidGenerator } from '#lib/server/id.js';
import { systemClock } from '#lib/server/clock.js';
import { error, fail, redirect } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/auth/guards.js';
import { getContact } from '#lib/server/domain/contacts/contacts.js';
import { ContactGoneError } from '#lib/server/domain/contacts/require-visible.js';
import { setBirthEstimate } from '#lib/server/domain/dates/birth-estimate.js';
import { say, translator } from '#lib/server/i18n/say.js';
import { dateRemindingActions } from '../../../_shared/date-reminding';
import { applyCommandFromForm, textOf, type CommandFormEdge } from '../../../_shared/command-form';
import type { Actions } from '../$types';

/** A day that is none is the member's mistake; a person out of sight is a page not found. */
const DEATH_FORM: CommandFormEdge = {
	fieldErrors: { day: 'errors.date.checkDay' },
	couldNotSave: 'errors.date.couldNotAdd',
	isGone: (err) => err instanceof ContactGoneError
};

/** The profile card's dates (docs/dev/02 §2.13). */
export const dateActions = {
	...dateRemindingActions((id) => `/contacts/${id}`),
	addDate: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		// The date field posts `--MM-DD` itself for a blank year (docs/dev/02 §2.13); unticked checkboxes are left out.
		const form = await request.formData();
		// A birthday given as an age alone is an estimated birth year (docs/dev/02 §2.13.1).
		const estimate = String(form.get('birthYearEstimate') ?? '');
		const asEstimate = form.get('kind') === 'birthday' && !form.get('date') && estimate !== '';
		const reading = readCommand({
			id: form.get('commandId') || ulidGenerator.next(),
			...(asEstimate
				? { type: 'contact.birthEstimate', payload: { contactId: params.id, year: estimate } }
				: {
						type: 'date.add',
						payload: { ...fromFormData(DateAddSchema, form), contactId: params.id }
					}),
			issuedAt: systemClock.now()
		});
		if (!reading.ok && reading.part === 'payload') {
			return fail(400, { dateError: say(locals, 'errors.date.needKindAndDay') });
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
				dateError:
					outcome?.status === 'refused'
						? outcome.reason(translator(locals))
						: say(locals, 'errors.date.couldNotAdd')
			});
		}

		throw redirect(303, `/contacts/${params.id}`);
	},

	removeDate: async ({ request, params, locals }) => {
		const form = await request.formData();
		return applyCommandFromForm(
			locals,
			form,
			'date.remove',
			fromFormData(DateRemoveSchema, form),
			DEATH_FORM,
			{ contactId: params.id, back: `/contacts/${params.id}` },
			(message, status) => {
				if (status === 404) throw error(404, message);
				return fail(400, {});
			}
		);
	},

	/** *Died* with the day if it is known, and *Not deceased* (docs/dev/02 §2.13.6). */
	setDeath: async ({ request, params, locals }) => {
		const form = await request.formData();
		return applyCommandFromForm(
			locals,
			form,
			'contact.setDeath',
			{ deceased: form.get('deceased') === 'yes', day: textOf(form, 'deathDay') || null },
			DEATH_FORM,
			{ contactId: params.id, back: `/contacts/${params.id}` },
			(message, status) => {
				if (status === 404) throw error(404, message);
				// A take-back is refused under the recorded line, not on the day's form.
				return fail(
					400,
					form.get('deceased') === 'no' ? { takeBackError: message } : { deathError: message }
				);
			}
		);
	},

	/** The profile's birthday goes with its estimate and its switch (docs/dev/02 §2.13.2). */
	removeBirthday: async ({ request, params, locals }) => {
		const form = await request.formData();
		return applyCommandFromForm(
			locals,
			form,
			'contact.setBirthday',
			{ date: null },
			DEATH_FORM,
			{ contactId: params.id, back: `/contacts/${params.id}` },
			(message, status) => {
				if (status === 404) throw error(404, message);
				return fail(400, {});
			}
		);
	},

	removeBirthEstimate: async ({ params, locals }) => {
		const viewer = requireViewer(locals);
		try {
			await setBirthEstimate(locals.services.records.importantDateDeps, viewer, {
				contactId: params.id,
				year: null
			});
		} catch (err) {
			if (err instanceof ContactGoneError) throw error(404, say(locals, 'errors.contact.notFound'));
			throw err;
		}
		throw redirect(303, `/contacts/${params.id}`);
	}
} satisfies Actions;
