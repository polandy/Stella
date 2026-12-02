// Focusing an `<input type="hidden">` does nothing, so a form opening on one would seem to ignore the click (docs/dev/05 §5.7).

/** As much of a control as the choice depends on. */
export interface FieldCandidate {
	/** Lower- or upper-case tag name; only `input` carries a meaningful `type`. */
	tagName: string;
	type?: string;
	disabled?: boolean;
	/** The DOM writes `hidden="until-found"` as a string; anything set at all means hidden. */
	hidden?: boolean | string;
}

/** Every control a form can open on, in document order. */
export const FIELD_SELECTOR = 'input, select, textarea, button, [tabindex]:not([tabindex="-1"])';

/** The first focusable control, or `null` when all are hidden or disabled, and the caller leaves focus where it is. */
export function firstField<T extends FieldCandidate>(controls: readonly T[]): T | null {
	return controls.find((control) => canTakeFocus(control)) ?? null;
}

function canTakeFocus(control: FieldCandidate): boolean {
	if (control.disabled === true || (control.hidden ?? false) !== false) return false;
	return !(control.tagName.toLowerCase() === 'input' && control.type?.toLowerCase() === 'hidden');
}
