import { error, json } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/auth/guards.js';
import * as v from 'valibot';
import type { SelectablePerson } from '#lib/people/select.js';
import { TranslatableError } from '#lib/i18n/translatable.js';
import { createContact } from '#lib/server/domain/contacts/create-contact.js';
import { getContact } from '#lib/server/domain/contacts/contacts.js';
import { say, translator } from '#lib/server/i18n/say.js';
import type { RequestHandler } from './$types';

// The quick-add use-case as JSON (docs/dev/02 §2.2.2), answering a person in the shape the picker renders for a search hit.

const optional = v.optional(v.pipe(v.string(), v.trim()));

const InlineCreateSchema = v.object({
	firstName: optional,
	lastName: optional,
	nickname: optional,
	/** Asked for when there is no last name, so this Thomas can be told from the next (§2.2.3). */
	description: optional,
	birthDate: optional,
	/** A `YYYY` worked out from an age alone (§2.13.1); a `birthDate` beside it wins. */
	birthYearEstimate: optional,
	visibility: v.optional(v.picklist(['shared', 'private']), 'shared')
});

export const POST: RequestHandler = async ({ request, locals }) => {
	// Before the body is read, so an anonymous caller is redirected rather than answered with a 400.
	const viewer = requireViewer(locals);

	// A body that is no JSON is the caller's mistake, answered like one that fails the schema.
	const body: unknown = await request.json().catch(() => null);
	const parsed = v.safeParse(InlineCreateSchema, body);
	if (!parsed.success) throw error(400, say(locals, 'errors.form.checkAndRetry'));

	const creator = {
		userId: viewer.id,
		householdId: viewer.householdId,
		locale: locals.locale,
		// New people are shared unless picked private (docs/dev/02 §2.10).
		defaultVisibility: 'shared' as const
	};

	let id: string;
	try {
		id = await createContact(locals.services.people.contactDeps, creator, parsed.output);
	} catch (err) {
		throw error(
			400,
			// A birthday that is no day, or a first name with nothing to know them by (§2.2.3).
			err instanceof TranslatableError
				? err.phrase(translator(locals))
				: say(locals, 'errors.contact.needAName')
		);
	}

	// Read back through the visibility-scoped path rather than echoing the input.
	const created = await getContact(locals.services.people.contactDeps, viewer, id);
	if (created === null) throw error(500, say(locals, 'errors.contact.couldNotCreate'));

	const person: SelectablePerson = {
		id: created.id,
		displayName: created.displayName,
		firstName: created.firstName,
		lastName: created.lastName,
		nickname: created.nickname,
		description: created.description,
		metPlace: created.metPlace,
		metDate: created.metDate,
		birthDate: created.birthDate,
		recordedBirth: created.recordedBirth,
		avatarPhotoId: created.avatarPhotoId
	};
	return json(person, { status: 201 });
};
