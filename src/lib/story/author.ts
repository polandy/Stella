// The viewer is "you", anyone else their first name; a removed member leaves no name, and the item says nothing rather than invent one.

/** What the viewer is called on their own items. */
export const SELF_LABEL = 'you';

/** The name the story puts on an item, or `null` when there is nobody to name. */
export function authorLabel(mine: boolean, name: string | null): string | null {
	if (mine) return SELF_LABEL;
	if (name === null) return null;
	const first = name.trim().split(/\s+/)[0];
	return first.length > 0 ? first : null;
}
