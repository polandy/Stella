import { journalTagHref } from '../hashtags/hashtags';
import { PARENT_CHILD_TYPE_KEY } from '../relationships/type-keys';
import { encodeRelationshipChoice } from '../relationships/type-options';

// Card ids are shared by redirects, *Mentioned in* links and anchors (docs/dev/05 §5.5); old `?tab=` links still resolve.

/** Cards in page order; the To-dos card sits under the identity card while something is open, else before *Mentioned in*. */
export const CONTACT_SECTIONS = [
	'relationships',
	'photos',
	'story',
	'notes',
	'gifts',
	'plans',
	'todos',
	'mentions'
] as const;

export type ContactSection = (typeof CONTACT_SECTIONS)[number];

/** The id the card carries, and the fragment that scrolls to it. */
export function sectionAnchor(section: ContactSection): string {
	return `section-${section}`;
}

/** The one place this URL is spelled; `query` is kept as given so propose pairs stay readable. */
export function contactSectionPath(
	contactId: string,
	section: ContactSection,
	query?: string
): string {
	const question = query === undefined ? '' : `?${query}`;
	return `/contacts/${contactId}${question}#${sectionAnchor(section)}`;
}

/** The id one entry carries on a person's journal page, which holds every entry. */
export function journalEntryAnchor(entryId: string): string {
	return `entry-${entryId}`;
}

/** A person's brief: what to know before a visit, on a page of its own (docs/dev/02 §2.2.5). */
export function briefPath(contactId: string): string {
	return `/contacts/${contactId}/brief`;
}

/** A link to one entry on a person's journal page — *On this day* opens a moment there. */
export function journalEntryPath(contactId: string, entryId: string): string {
	return `/contacts/${contactId}/journal#${journalEntryAnchor(entryId)}`;
}

/** The entry's link from a stream or a search hit; a tag filter it was found by stays on. */
export function journalEntryHref(contactId: string, entryId: string, tag?: string): string {
	return tag
		? `${journalTagHref(contactId)(tag)}#${journalEntryAnchor(entryId)}`
		: journalEntryPath(contactId, entryId);
}

/** Which card a passive reference opens: a note is read on Notes, an entry in the story. */
export const SECTION_FOR_REFERENCE = {
	note: 'notes',
	journal: 'story'
} as const satisfies Record<string, ContactSection>;

/** Old tab names, so a bookmarked `?tab=` still lands on its card. */
export const SECTION_FOR_LEGACY_TAB = {
	people: 'relationships',
	story: 'story',
	notes: 'notes',
	photos: 'photos',
	mentions: 'mentions'
} as const satisfies Record<string, ContactSection>;

/** The card an old `?tab=` value asked for, or null when it names none. */
export function sectionForLegacyTab(value: string | null): ContactSection | null {
	if (value === null) return null;
	return Object.hasOwn(SECTION_FOR_LEGACY_TAB, value)
		? SECTION_FOR_LEGACY_TAB[value as keyof typeof SECTION_FOR_LEGACY_TAB]
		: null;
}

/** The relationship form open, nobody chosen; `?relate=<id>` names the other end. */
export function addRelationshipPath(contactId: string): string {
	return contactSectionPath(contactId, 'relationships', 'relate=');
}

/** The query that presets the relationship form's type (`?as=`, a `encodeRelationshipChoice`). */
export const RELATE_AS_PARAM = 'as';

/** The relationship form preset to *Child of*, where the tree's missing-parent slot leads (docs/dev/02 §2.7). */
export function addParentPath(contactId: string): string {
	const childOf = encodeRelationshipChoice(PARENT_CHILD_TYPE_KEY, 'reverse');
	return contactSectionPath(contactId, 'relationships', `relate=&${RELATE_AS_PARAM}=${childOf}`);
}
