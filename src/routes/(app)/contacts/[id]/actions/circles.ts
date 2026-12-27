import { dispatchCommand } from '#lib/server/domain/commands/dispatch.js';
import { readCommand } from '#lib/server/commands/parse.js';
import { fromFormData } from '#lib/commands/form-data.js';
import {
	CircleJoinSchema,
	CircleLeaveSchema,
	CircleSetRoleSchema
} from '#lib/commands/person-payloads.js';
import { ulidGenerator } from '#lib/server/id.js';
import { systemClock } from '#lib/server/clock.js';
import { error, fail, redirect } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/auth/guards.js';
import { ContactGoneError } from '#lib/server/domain/contacts/require-visible.js';
import { say, translator } from '#lib/server/i18n/say.js';
import { applyCommandFromForm, type CommandFormEdge } from '../../../_shared/command-form';
import type { Actions } from '../$types';

/** A person gone meanwhile is a page not found. */
const LEAVE_FORM: CommandFormEdge = {
	fieldErrors: { circleId: 'errors.form.checkAndRetry' },
	couldNotSave: 'errors.form.checkAndRetry',
	isGone: (err) => err instanceof ContactGoneError
};

/** The profile card's circles (docs/dev/02 §2.7). */
export const circleActions = {
	joinCircle: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		// A command (docs/dev/04 §4.11.2), named by the form so one kept on the phone is recognised.
		const form = await request.formData();
		const reading = readCommand({
			id: form.get('commandId') || ulidGenerator.next(),
			type: 'circle.join',
			payload: { ...fromFormData(CircleJoinSchema, form), contactId: params.id },
			issuedAt: systemClock.now()
		});
		if (!reading.ok) return fail(400, { circleError: say(locals, 'errors.circle.needName') });
		const { command } = reading;
		const author = {
			userId: viewer.id,
			householdId: viewer.householdId,
			locale: locals.locale
		};
		const outcome = await dispatchCommand(locals.services.offline.commandDeps, author, command);
		if (outcome.status !== 'applied') {
			return fail(400, {
				circleError:
					outcome.status === 'refused'
						? outcome.reason(translator(locals))
						: say(locals, 'errors.circle.couldNotAdd')
			});
		}

		throw redirect(303, `/contacts/${params.id}`);
	},

	// Their role in one circle, changed where their circles are read (docs/dev/02 §2.2); a command, so a change set can take it back.
	setCircleRole: async ({ request, params, locals }) => {
		const form = await request.formData();
		// A file part is not a role: refuse it rather than let it read as no role.
		if (typeof (form.get('role') ?? '') !== 'string') {
			return fail(400, { circleError: say(locals, 'errors.form.checkAndRetry') });
		}
		return applyCommandFromForm(
			locals,
			form,
			'circle.setRole',
			fromFormData(CircleSetRoleSchema, form),
			LEAVE_FORM,
			{ contactId: params.id, back: `/contacts/${params.id}` },
			(message, status) => {
				if (status === 404) throw error(404, message);
				return fail(400, { circleError: message });
			}
		);
	},

	leaveCircle: async ({ request, params, locals }) => {
		const form = await request.formData();
		return applyCommandFromForm(
			locals,
			form,
			'circle.leave',
			fromFormData(CircleLeaveSchema, form),
			LEAVE_FORM,
			{ contactId: params.id, back: `/contacts/${params.id}` },
			(message, status) => {
				if (status === 404) throw error(404, message);
				return fail(400, { circleError: message });
			}
		);
	}
} satisfies Actions;
