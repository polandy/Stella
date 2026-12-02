import * as v from 'valibot';
import type { Translate } from '#lib/i18n/translate.js';
import type { Viewer } from '#lib/server/access/visibility.js';
import { getContact, type ContactLookupDeps } from '#lib/server/domain/contacts/contacts.js';
import {
	ContradictoryRelationshipError,
	DuplicateRelationshipError,
	createRelationship,
	type CreateRelationshipDeps
} from '#lib/server/domain/relationships/relationships.js';
import {
	dismissSuggestion,
	restoreSuggestion,
	type SuggestionReviewDeps
} from '#lib/server/domain/relationships/suggestion-review.js';
import { RELATIONS } from '#lib/suggestions/types.js';

// One home for the answers on every screen, so they cannot drift (docs/dev/02 §2.4.1, ADR-117); each returns `null` on success or a `RefusedAnswer`, and never redirects.

/** `AppServices` narrowed to what the answers call, so a route passes `locals.services` as it is. */
export interface ClaimAnswerServices {
	people: { contactDeps: ContactLookupDeps };
	relationships: {
		relationshipDeps: CreateRelationshipDeps;
		suggestionReviewDeps: SuggestionReviewDeps;
	};
}

/** The `status` travels with the reason, so no route matches translated text to pick a code. */
export interface RefusedAnswer {
	status: 400 | 409;
	message: string;
}

const refused = (message: string, status: 400 | 409 = 400): RefusedAnswer => ({ status, message });

/** A claim being answered: the relation and the two people, from either end. */
const ClaimSchema = v.object({
	relation: v.picklist(RELATIONS),
	fromId: v.pipe(v.string(), v.minLength(1)),
	toId: v.pipe(v.string(), v.minLength(1))
});

/** A claim being accepted, which stores a link and so names the type it would be stored as. */
const AcceptSchema = v.object({
	fromId: v.pipe(v.string(), v.minLength(1)),
	toId: v.pipe(v.string(), v.minLength(1)),
	typeId: v.pipe(v.string(), v.minLength(1))
});

/** The fields a form hands over, whichever screen it sits on. */
export type AnswerForm = Pick<FormData, 'get'>;

const read = (form: AnswerForm, ...names: string[]) =>
	Object.fromEntries(names.map((name) => [name, form.get(name)]));

/** Through the same checked use-case as manual entry, so a contradicting suggestion is refused alike. */
export async function acceptClaim(
	services: ClaimAnswerServices,
	viewer: Viewer,
	form: AnswerForm,
	t: Translate
): Promise<RefusedAnswer | null> {
	const parsed = v.safeParse(AcceptSchema, read(form, 'fromId', 'toId', 'typeId'));
	if (!parsed.success) return refused(t('errors.relationship.badSuggestion'));

	const [from, to] = await Promise.all([
		getContact(services.people.contactDeps, viewer, parsed.output.fromId),
		getContact(services.people.contactDeps, viewer, parsed.output.toId)
	]);
	if (!from || !to) return refused(t('errors.person.notFound'));

	try {
		await createRelationship(services.relationships.relationshipDeps, viewer, {
			fromContactId: parsed.output.fromId,
			toContactId: parsed.output.toId,
			typeId: parsed.output.typeId,
			description: null
		});
	} catch (err) {
		// A contradiction says why; a duplicate is silent, since the link is there either way.
		if (err instanceof ContradictoryRelationshipError) {
			return refused(t('errors.relationship.contradiction'), 409);
		}
		if (!(err instanceof DuplicateRelationshipError)) {
			return refused(t('errors.relationship.couldNotAdd'));
		}
	}
	return null;
}

/** The household decided, so the *no* holds for every member however a rule reaches it later (§6.4). */
export async function declineClaim(
	services: ClaimAnswerServices,
	viewer: Viewer,
	form: AnswerForm,
	t: Translate
): Promise<RefusedAnswer | null> {
	const parsed = v.safeParse(ClaimSchema, read(form, 'relation', 'fromId', 'toId'));
	if (!parsed.success) return refused(t('errors.relationship.badSuggestion'));

	return (await dismissSuggestion(
		services.relationships.suggestionReviewDeps,
		viewer,
		parsed.output
	))
		? null
		: refused(t('errors.person.notFound'));
}

/** Take a *no* back, so the claim is offered again on the next review (§6.5). */
export async function restoreClaim(
	services: ClaimAnswerServices,
	viewer: Viewer,
	form: AnswerForm,
	t: Translate
): Promise<RefusedAnswer | null> {
	const parsed = v.safeParse(ClaimSchema, read(form, 'relation', 'fromId', 'toId'));
	if (!parsed.success) return refused(t('errors.relationship.badSuggestion'));

	// Nothing to take back is not a failure worth a message: the claim is offered either way.
	await restoreSuggestion(services.relationships.suggestionReviewDeps, viewer, parsed.output);
	return null;
}
