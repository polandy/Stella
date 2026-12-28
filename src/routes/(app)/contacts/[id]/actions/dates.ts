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

/** A day or estimate that is none is the member's mistake. */
const BIRTHDAY_FORM: CommandFormEdge = {
	fieldErrors: { date: 'errors.date.checkDay', estimate: 'errors.date.checkDay' },
	couldNotSave: 'errors.date.couldNotAdd',
	isGone: (err) => err instanceof ContactGoneError
};

/** The birthday the form was opened on, when it says so: Stella refuses the save once that changed (docs/dev/02 §2.13.2). */
function openedWith(form: FormData): { was?: { date: string | null; estimate: string | null } } {
	if (!form.has('wasDate')) return {};
	return {
		was: { date: textOf(form, 'wasDate') || null, estimate: textOf(form, 'wasEstimate') || null }
	};
}

/** The profile card's dates (docs/dev/02 §2.13). */
export const dateActions = {
	...dateRemindingActions((id) => `/contacts/${id}`),
	addDate: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		// The date field posts `--MM-DD` itself for a blank year (docs/dev/02 §2.13); unticked checkboxes are left out.
		const form = await request.formData();
		const reading = readCommand({
			id: form.get('commandId') || ulidGenerator.next(),
			type: 'date.add',
			payload: { ...fromFormData(DateAddSchema, form), contactId: params.id },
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

	/** The birthday the form describes: a day, a day with an estimated year, or an estimate alone (docs/dev/02 §2.13.2). */
	setBirthday: async ({ request, params, locals }) => {
		const form = await request.formData();
		const date = textOf(form, 'date') || null;
		const estimate = textOf(form, 'estimate') || null;
		// Saving nothing is no way to remove it: that has its own action.
		if (date === null && estimate === null) {
			return fail(400, { birthdayError: say(locals, 'errors.date.needKindAndDay') });
		}
		return applyCommandFromForm(
			locals,
			form,
			'contact.setBirthday',
			{ date, estimate, ...openedWith(form) },
			BIRTHDAY_FORM,
			{ contactId: params.id, back: `/contacts/${params.id}` },
			(message, status) => {
				if (status === 404) throw error(404, message);
				return fail(400, { birthdayError: message });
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
			{ date: null, ...openedWith(form) },
			DEATH_FORM,
			{ contactId: params.id, back: `/contacts/${params.id}` },
			(message, status) => {
				if (status === 404) throw error(404, message);
				return fail(400, {});
			}
		);
	}
} satisfies Actions;
