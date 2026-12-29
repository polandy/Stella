// What the page of the description's form shows (docs/dev/02 §2.28.17).

/** A form as it is stored: trimmed, a posted CRLF as one line break. */
export function normalizedForm(text: string): string {
	return text.replaceAll('\r\n', '\n').trim();
}

export interface FormCard {
	/** What the line under the field says after the count. */
	line: 'default' | 'unsaved' | 'saved' | 'empty' | null;
	canReset: boolean;
	canSave: boolean;
}

export function formCard(state: {
	field: string;
	/** What holds now: the saved form, or the default. */
	stored: string;
	/** The default in the reader's language. */
	fallback: string;
	/** Whether this page has just saved. */
	saved: boolean;
}): FormCard {
	const field = normalizedForm(state.field);
	const isDefault = field === normalizedForm(state.fallback);
	const canReset = !isDefault;
	if (field === '') return { line: 'empty', canReset, canSave: false };
	if (field !== normalizedForm(state.stored)) return { line: 'unsaved', canReset, canSave: true };
	const line = isDefault ? 'default' : state.saved ? 'saved' : null;
	return { line, canReset, canSave: false };
}

/** How long a try-out took, as the page says it. */
export function wholeSeconds(milliseconds: number): number {
	return Math.max(1, Math.round(milliseconds / 1000));
}
