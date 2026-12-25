import { dispatchCommand } from '#lib/server/domain/commands/dispatch.js';
import { readCommand } from '#lib/server/commands/parse.js';
import { fromFormData } from '#lib/commands/form-data.js';
import {
	RelationshipAddManySchema,
	RelationshipAddSchema,
	RelationshipEditSchema,
	RelationshipRemoveSchema
} from '#lib/commands/person-payloads.js';
import { ulidGenerator } from '#lib/server/id.js';
import { systemClock } from '#lib/server/clock.js';
import { fail, redirect } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/auth/guards.js';
import { proposeHref } from '#lib/people/propose.js';
import { decodeRelationshipChoice } from '#lib/relationships/type-options.js';
import { contactSectionPath } from '#lib/people/sections.js';
import {
	RelationshipGoneError,
	removeRelationships
} from '#lib/server/domain/relationships/relationships.js';
import { InvalidRelationshipDetailsError } from '#lib/server/domain/relationships/details.js';
import { applyCommandFromForm, type CommandFormEdge } from '../../../_shared/command-form';
import { acceptClaim, declineClaim, restoreClaim } from '../../../_shared/suggestion-answers';
import { RelationshipsRefusedError } from '#lib/server/domain/relationships/add-many.js';
import { say, translator } from '#lib/server/i18n/say.js';
import { reviewPath } from '../review-path';
import type { Actions } from '../$types';

/** A link gone meanwhile is a page not found; nothing here is a field the member mistyped. */
const REMOVE_FORM: CommandFormEdge = {
	fieldErrors: {},
	couldNotSave: 'errors.relationship.couldNotSave',
	isGone: (err) => err instanceof RelationshipGoneError
};

/** What a refused edit answers: gone, not a real detail, or in the way of another link. */
function editRefusalStatus(error: unknown): number {
	if (error instanceof RelationshipGoneError) return 404;
	return error instanceof InvalidRelationshipDetailsError ? 400 : 409;
}

/** The relationships card: links, their corrections, and the answers to suggestions (docs/dev/02 §2.4). */
export const relationshipActions = {
	addRelationship: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		// A command (docs/dev/04 §4.11.2) named by the form so one kept on the phone is recognised; `addRelationshipChecked` holds every check.
		const form = await request.formData();
		const reading = readCommand({
			id: form.get('commandId') || ulidGenerator.next(),
			type: 'relationship.add',
			payload: { ...fromFormData(RelationshipAddSchema, form), contactId: params.id },
			issuedAt: systemClock.now()
		});
		if (!reading.ok) {
			return fail(400, { error: say(locals, 'errors.relationship.needPersonAndType') });
		}
		const { command } = reading;
		const author = {
			userId: viewer.id,
			householdId: viewer.householdId,
			locale: locals.locale
		};
		const outcome = await dispatchCommand(locals.services.offline.commandDeps, author, command);
		if (outcome.status !== 'applied') {
			return fail(outcome.status === 'refused' ? 409 : 400, {
				error:
					outcome.status === 'refused'
						? outcome.reason(translator(locals))
						: say(locals, 'errors.relationship.couldNotAdd')
			});
		}

		// Come back with the new pair named, so its implied links can be offered.
		throw redirect(303, proposeHref(params.id, [command.payload.targetId]));
	},

	/** Links several people (docs/dev/02 §2.4, ADR-118), all or nothing; a refusal names each refused person, and the new ids let one *Undo* take the batch back. */
	addRelationships: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		const form = await request.formData();
		const targetIds = form.getAll('targetId');
		const sinceDates = form.getAll('sinceDate');
		// A since field per person, even when blank; a form that lost the pairing is not guessed at.
		if (sinceDates.length !== targetIds.length) {
			return fail(400, { error: say(locals, 'errors.relationship.needPersonAndType') });
		}
		const reading = readCommand({
			id: form.get('commandId') || ulidGenerator.next(),
			type: 'relationship.addMany',
			payload: {
				...fromFormData(RelationshipAddManySchema, form),
				links: targetIds.map((targetId, index) => ({ targetId, sinceDate: sinceDates[index] })),
				contactId: params.id
			},
			issuedAt: systemClock.now()
		});
		if (!reading.ok) {
			return fail(400, { error: say(locals, 'errors.relationship.needPersonAndType') });
		}
		const { command } = reading;

		const author = {
			userId: viewer.id,
			householdId: viewer.householdId,
			locale: locals.locale
		};
		const outcome = await dispatchCommand(locals.services.offline.commandDeps, author, command);
		if (outcome.status === 'applied') return { relationshipIds: outcome.result.relationshipIds };
		if (outcome.status !== 'refused') {
			return fail(400, { error: say(locals, 'errors.relationship.couldNotAdd') });
		}
		const t = translator(locals);
		const refusals =
			outcome.error instanceof RelationshipsRefusedError
				? outcome.error.refusals.map((refusal) => ({
						targetId: refusal.targetId,
						reason: refusal.reason(t)
					}))
				: [];
		return fail(409, { error: outcome.reason(t), refusals });
	},

	/** Every `relationshipId` posted, or none when any is gone or out of sight. */
	removeRelationships: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		const ids = (await request.formData()).getAll('relationshipId');
		if (ids.length === 0 || !ids.every((id): id is string => typeof id === 'string' && id !== '')) {
			return fail(400, {});
		}
		if (!(await removeRelationships(locals.services.relationships.relationshipDeps, viewer, ids))) {
			return fail(404, { error: say(locals, 'errors.relationship.notFound') });
		}
		throw redirect(303, contactSectionPath(params.id, 'relationships'));
	},

	/** Correct a link: its specifics, and its type where the tie was named wrongly (docs/dev/02 §2.4). */
	editRelationship: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		const form = await request.formData();
		const reading = readCommand({
			id: form.get('commandId') || ulidGenerator.next(),
			type: 'relationship.edit',
			payload: { ...fromFormData(RelationshipEditSchema, form), contactId: params.id },
			issuedAt: systemClock.now()
		});
		// A choice the picker did not write names no type and no side, so it cannot be stored.
		const choice = reading.ok ? reading.command.payload.typeChoice : null;
		if (!reading.ok || (choice && !decodeRelationshipChoice(choice))) {
			return fail(400, { error: say(locals, 'errors.relationship.couldNotSave') });
		}
		const author = {
			userId: viewer.id,
			householdId: viewer.householdId,
			locale: locals.locale
		};
		const outcome = await dispatchCommand(
			locals.services.offline.commandDeps,
			author,
			reading.command
		);
		if (outcome.status === 'refused') {
			return fail(editRefusalStatus(outcome.error), { error: outcome.reason(translator(locals)) });
		}
		if (outcome.status !== 'applied') {
			return fail(400, { error: say(locals, 'errors.relationship.couldNotSave') });
		}

		throw redirect(303, contactSectionPath(params.id, 'relationships'));
	},

	/** Take back a link that was entered wrong (docs/dev/02 §2.4). Undo is the page's own. */
	removeRelationship: async ({ request, params, locals }) => {
		const form = await request.formData();
		return applyCommandFromForm(
			locals,
			form,
			'relationship.remove',
			fromFormData(RelationshipRemoveSchema, form),
			REMOVE_FORM,
			{ contactId: params.id, back: contactSectionPath(params.id, 'relationships') },
			(message, status) => (status === 404 ? fail(404, { error: message }) : fail(400, {}))
		);
	},

	/** Both endpoints are checked against the viewer; the pair is carried on so the other suggestions stay (docs/dev/02 §2.4.1). */
	addProposedRelationship: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		const form = await request.formData();
		const refusal = await acceptClaim(locals.services, viewer, form, translator(locals));
		if (refusal) return fail(refusal.status, { error: refusal.message });

		// The pointer the block hangs on, so confirming one row keeps the others on screen.
		const propose = form.get('propose');
		const back = typeof propose === 'string' && propose ? `propose=${propose}` : undefined;
		throw redirect(303, contactSectionPath(params.id, 'relationships', back));
	},

	/** The household's *no* holds for every member however a rule reaches the claim later (ADR-117); `restoreSuggestion` takes it back. */
	dismissSuggestion: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		const refusal = await declineClaim(
			locals.services,
			viewer,
			await request.formData(),
			translator(locals)
		);
		if (refusal) return fail(refusal.status, { error: refusal.message });
		throw redirect(303, reviewPath(params.id));
	},

	/** Take a *no* back, so the claim is offered again on the next review (§6.5). */
	restoreSuggestion: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		const refusal = await restoreClaim(
			locals.services,
			viewer,
			await request.formData(),
			translator(locals)
		);
		if (refusal) return fail(refusal.status, { error: refusal.message });
		throw redirect(303, reviewPath(params.id));
	}
} satisfies Actions;
