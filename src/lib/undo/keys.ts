// A key names one thing while its undo window is open; the list hides it and the store commits at most one removal per key.

/** The kinds of thing that can be removed with undo. */
export const REMOVAL_KINDS = [
	'journal',
	'interaction',
	'note',
	// A photo of a person's gallery, or of a circle's.
	'photo',
	'circle-photo',
	'field',
	'date',
	// *Not again* on a *Coming up* entry; its id is `contact/date` (the date row's id, or `birthday` for a derived one).
	'date-mute',
	'gift',
	// Bought for everyone* or *Remove all open* of one idea several people get; its id is `bought/group` or `remove/group`.
	'gift-group',
	'plan',
	// An item of the household's gift stock (§2.25.17).
	'stock',
	'todo',
	'tag',
	'membership',
	// Someone moving out of a shared home; its id is `home/contact`.
	'home-member',
	'relationship',
	'relationship-type',
	// A suggestion answered on a review screen; its id is the claim's, never the rule's.
	'suggestion',
	// A row of *Find your people* being ignored; its id is the contact's.
	'immich-ignore',
	// An ignored pair being proposed again; its id is `contact/person`.
	'immich-ignored',
	// A face of *New from Immich* being ignored; its id is the Immich person's.
	'immich-newcomer-ignore',
	// An ignored face of *New from Immich* being proposed again; its id is the Immich person's.
	'immich-newcomer-ignored'
] as const;

export type RemovalKind = (typeof REMOVAL_KINDS)[number];

/** The key for one removable thing; unique across kinds even when ids repeat. */
export function removalKey(kind: RemovalKind, id: string): string {
	return `${kind}:${id}`;
}
