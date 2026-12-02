/** Null when the picture said nothing (docs/dev/02 §2.14); a non-text field becomes unreadable text, so the use-case refuses it rather than dropping it. */
export function takenAtField(form: FormData): string | null {
	const value = form.get('takenAt');
	if (value === null) return null;
	return typeof value === 'string' ? value : '';
}
