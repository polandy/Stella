// The viewer is *self*, anyone else their first name; a removed member leaves no name, and the item says nothing rather than invent one.

/** Who an item names: the viewer, or someone by first name; the catalogue words the viewer. */
export type Author = { readonly self: true } | { readonly self: false; readonly name: string };

const SELF: Author = { self: true };

/** The first part of a member's name, or `null` when there is none to show. */
export function firstName(name: string | null): string | null {
	if (name === null) return null;
	const first = name.trim().split(/\s+/)[0];
	return first.length > 0 ? first : null;
}

/** Who the story puts on an item, or `null` when there is nobody to name. */
export function authorLabel(mine: boolean, name: string | null): Author | null {
	if (mine) return SELF;
	const first = firstName(name);
	return first === null ? null : { self: false, name: first };
}
