import type { CardPhoto } from '#lib/people/photo-card.js';
import type { GlimpsePhoto } from '#lib/immich/strip.js';
import type { GiverSuggestion } from '#lib/gifts/giver-suggestions.js';
import type { SelectablePerson } from '#lib/people/select.js';
import type { RelationshipCategory } from '#lib/relationships/categories.js';
import type { ANY_PARENT_KIND, Exclusion } from '#lib/relationships/exclusions.js';
import type { ParentKind } from '#lib/relationships/parent-kinds.js';
import type { RelationshipTypeOption } from '#lib/relationships/type-options.js';
import type { ActionData, PageData } from '../../../routes/(app)/contacts/[id]/$types';

// Sections read the page's own `load` and action types, so a field `load` stops sending fails `bun run check`.

/** What the person page's `load` hands its sections. */
export type PersonPageData = PageData;

/** The result of the page's last form action, carrying each section's error. */
export type PersonForm = ActionData;

/** The person a refused merge came back with, so its step reopens on them (docs/dev/05 §5.5). */
export function refusedMergeOf(form: PersonForm): string | null {
	return form && 'mergedId' in form && typeof form.mergedId === 'string' ? form.mergedId : null;
}

/** Why the server refused to delete this person, if it just did. */
export function refusedDeleteOf(form: PersonForm): string | null {
	return form && 'deleteError' in form && typeof form.deleteError === 'string'
		? form.deleteError
		: null;
}

/** The relationship picker's entries: every type, read from each of its sides. */
export type RelationshipChoices = RelationshipTypeOption<
	PersonPageData['relationshipTypes'][number]
>[];

/** What the household's records rule out for one picker entry and target, or null. */
export type ExclusionOf = (
	option: { type: { key: string; category: RelationshipCategory }; side: 'forward' | 'reverse' },
	targetId: string | null | undefined,
	exceptId?: string | null,
	former?: boolean,
	parentKind?: ParentKind | typeof ANY_PARENT_KIND
) => Exclusion | null;

/** A photo on the Photos card — a gallery photo or one from Immich — with where it lives. */
export type CardEntry = CardPhoto<PersonPageData['gallery'][number], GlimpsePhoto>;

/** A gift's way into *Who has it?* (docs/dev/02 §2.25.11): who else it is for, and how to open it. */
export interface GroupLink {
	names: string[];
	open: () => void;
}

/** Whom the Gifts card offers as a giver (docs/dev/02 §2.25.12), worked out once per card. */
export interface GiverChoices {
	ties: GiverSuggestion[];
	household: GiverSuggestion[];
	/** Everyone a search may find. */
	people: SelectablePerson[];
	/** The person the gifts are for, never their own giver. */
	recipientId: string;
	/** The viewer's own person, when they have one: alone as giver it reads *From me*. */
	selfContactId: string | null;
}
