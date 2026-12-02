import { error, fail, type RequestEvent } from '@sveltejs/kit';
import * as v from 'valibot';
import type { Locale } from '#lib/i18n/locales.js';
import type { Translate } from '#lib/i18n/translate.js';
import type { Viewer } from '#lib/server/access/visibility.js';
import { requireViewer } from '#lib/server/auth/guards.js';
import {
	EmptyLastNameError,
	LastNameChangedError,
	LastNameWouldOverwriteError,
	setLastNames,
	takeBackLastName,
	type LastNameDeps
} from '#lib/server/domain/contacts/last-names.js';
import { translator } from '#lib/server/i18n/say.js';
import { LAST_NAME_CHANGED_STATUS } from '#lib/surnames/chip-give.js';

// The one action behind every path giving several people a last name (docs/dev/02 §2.2.4): every id visible or nothing written, no silent overwrite, one log line.

const SetLastNamesSchema = v.object({
	lastName: v.pipe(v.string(), v.trim(), v.minLength(1)),
	contactIds: v.pipe(v.array(v.pipe(v.string(), v.minLength(1))), v.minLength(1)),
	/** Those of `contactIds` ticked by hand to replace the last name they already have. */
	replaceIds: v.array(v.string())
});

/** The slice of `locals.services.people` the action writes through. */
export interface LastNameServices {
	lastNameDeps: LastNameDeps;
}

/** Takes deps and the translator as arguments, so a test hands in a fake (docs/dev/08 §8.3). */
export async function setLastNamesFromForm(
	people: LastNameServices,
	viewer: Viewer,
	form: Pick<FormData, 'get' | 'getAll'>,
	locale: Locale,
	t: Translate
) {
	const parsed = v.safeParse(SetLastNamesSchema, {
		lastName: form.get('lastName') ?? '',
		contactIds: form.getAll('contactId'),
		replaceIds: form.getAll('replaceId')
	});
	if (!parsed.success) return fail(400, { lastNamesError: t('errors.contact.emptyLastName') });

	const { lastName, contactIds, replaceIds } = parsed.output;
	const replace = new Set(replaceIds);
	try {
		const written = await setLastNames(
			people.lastNameDeps,
			viewer,
			contactIds.map((contactId) => ({ contactId, lastName, replace: replace.has(contactId) })),
			locale
		);
		if (written === null) throw error(404, t('errors.contact.notFound'));
		return { lastNamesSet: written };
	} catch (err) {
		if (err instanceof EmptyLastNameError || err instanceof LastNameWouldOverwriteError)
			return fail(400, { lastNamesError: err.phrase(t) });
		throw err;
	}
}

export const lastNameActions = {
	setLastNames: async ({ request, locals }: RequestEvent) =>
		setLastNamesFromForm(
			locals.services.people,
			requireViewer(locals),
			await request.formData(),
			locals.locale,
			translator(locals)
		)
};

const TakeBackLastNameSchema = v.object({
	contactId: v.pipe(v.string(), v.minLength(1)),
	lastName: v.pipe(v.string(), v.trim(), v.minLength(1)),
	beforeDisplayName: v.pipe(v.string(), v.trim(), v.minLength(1)),
	/** Blank when the person had no first name before. */
	beforeFirstName: v.pipe(v.string(), v.trim())
});

/** *Undo* on the profile chip's toast (docs/dev/02 §2.2.4.6): a `LAST_NAME_CHANGED_STATUS` message, nothing written, when the name changed meanwhile. */
export async function takeBackLastNameFromForm(
	people: LastNameServices,
	viewer: Viewer,
	form: Pick<FormData, 'get'>,
	locale: Locale,
	t: Translate
) {
	const parsed = v.safeParse(TakeBackLastNameSchema, {
		contactId: form.get('contactId') ?? '',
		lastName: form.get('lastName') ?? '',
		beforeDisplayName: form.get('beforeDisplayName') ?? '',
		beforeFirstName: form.get('beforeFirstName') ?? ''
	});
	if (!parsed.success) return fail(400, { lastNamesError: t('errors.contact.emptyLastName') });

	const { contactId, lastName, beforeDisplayName, beforeFirstName } = parsed.output;
	try {
		const found = await takeBackLastName(
			people.lastNameDeps,
			viewer,
			{
				contactId,
				lastName,
				before: { displayName: beforeDisplayName, firstName: beforeFirstName || null }
			},
			locale
		);
		if (!found) throw error(404, t('errors.contact.notFound'));
		return { lastNameTakenBack: true };
	} catch (err) {
		if (err instanceof LastNameChangedError)
			return fail(LAST_NAME_CHANGED_STATUS, { lastNamesError: err.phrase(t) });
		throw err;
	}
}

/** Only the person page offers the chip, so only it takes a chip's name back. */
export const lastNameTakeBackActions = {
	takeBackLastName: async ({ request, locals }: RequestEvent) =>
		takeBackLastNameFromForm(
			locals.services.people,
			requireViewer(locals),
			await request.formData(),
			locals.locale,
			translator(locals)
		)
};
