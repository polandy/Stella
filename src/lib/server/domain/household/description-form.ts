import { DESCRIPTION_FORM_MAX } from '../../../assistant/uniform';
import { phrase, type Phrase } from '../../../i18n/phrase';
import { TranslatableError } from '../../../i18n/translatable';
import type { Remover, Viewer } from '../../access/visibility';
import { NotAnAdminError } from './remove-member';

// The household's one form for a description: an admin sets it, every member reads it (docs/dev/02 §2.28.17).

export interface DescriptionFormStore {
	descriptionFormOf(householdId: string): Promise<string | null>;
	saveDescriptionForm(householdId: string, form: string | null): Promise<void>;
}

export interface DescriptionFormDeps {
	households: DescriptionFormStore;
}

export class InvalidDescriptionFormError extends TranslatableError {
	constructor(reason: Phrase) {
		super(reason, 'InvalidDescriptionFormError');
	}
}

/** Null while the household has saved none. */
export function descriptionFormOf(
	deps: DescriptionFormDeps,
	viewer: Viewer
): Promise<string | null> {
	return deps.households.descriptionFormOf(viewer.householdId);
}

/** Null goes back to the default. */
export async function setDescriptionForm(
	deps: DescriptionFormDeps,
	actor: Remover,
	text: string | null
): Promise<void> {
	if (!actor.isAdmin) throw new NotAnAdminError();
	await deps.households.saveDescriptionForm(
		actor.householdId,
		text === null ? null : checked(text)
	);
}

function checked(text: string): string {
	// A posted textarea breaks lines with CRLF; the page counts one character for each.
	const form = text.replaceAll('\r\n', '\n').trim();
	if (form === '') throw new InvalidDescriptionFormError(phrase('errors.form.empty'));
	if (form.length > DESCRIPTION_FORM_MAX) {
		throw new InvalidDescriptionFormError(
			phrase('errors.form.long', { max: DESCRIPTION_FORM_MAX })
		);
	}
	return form;
}
