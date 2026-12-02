import type { FocusDestination } from './focus-return';

/** Reads where a `focusout` from `form` sent focus, for `focusLeftForm`; decides nothing. */
export function focusDestination(form: Element, next: EventTarget | null): FocusDestination {
	if (!(next instanceof Node)) return 'nowhere';
	if (next === document.body) return 'page';
	return form.contains(next) ? 'inside' : 'elsewhere';
}
