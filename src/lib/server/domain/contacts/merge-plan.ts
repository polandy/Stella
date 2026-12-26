// A merge's table walk as data, run by `db/contact-merge.ts`; `db/merge-plan-coverage.test.ts` fails until a new person column is listed; the search index is not listed, its triggers follow every row the plan moves.

import { phrase } from '../../../i18n/phrase';
import { TranslatableError } from '../../../i18n/translatable';
import type { Visibility } from '../../access/visibility';

/** `cannot-collide`: nothing keys on the column, or an earlier settlement cleared every collision, so a plain update; `survivor-keeps`: part of a key, the survivor's row stays. */
export type MergeConflictRule = 'cannot-collide' | 'survivor-keeps';

export type MergeSettlement =
	/** A cut the merged record wears becomes a photo of its own before its photos move. */
	| 'turn-merged-cuts'
	/** The survivor stands in among each entry's people; two same-day entries by one member about the same people merge. */
	| 'move-journal-subjects'
	/** A link to a third person lands in stored order (`merge-links.ts`). */
	| 'move-links-in-stored-order'
	/** A link between the two would point at the survivor themselves, which the table refuses; it goes first. */
	| 'drop-links-between-the-two'
	/** A membership of a circle the survivor is already in; nothing keys on it, so drop it. */
	| 'drop-memberships-survivor-has'
	/** Once both moved, the survivor leaves their own interactions' people; runs after interactions and participants are repointed. */
	| 'drop-survivor-from-own-interactions'
	/** One open idea per person in a group (ADR-134): the merged record's duplicate leaves it. */
	| 'unlink-merged-duplicate-group-ideas'
	/** A gift the one gave the other would come from its own person; it names no giver then. */
	| 'drop-givers-of-own-gifts'
	/** Once both moved, each giver is named once and never for their own gift. */
	| 'drop-repeated-co-givers'
	/** An `@{contact:<id>}` of the merged record in a note or moment names the survivor instead. */
	| 'rewrite-mention-tokens'
	/** A person has one birthday (§2.13.2): a survivor with one, on the record or as a date, keeps it. */
	| 'drop-merged-birthday-survivor-has';

export type MergeStep =
	| { kind: 'repoint'; table: string; column: string; onConflict: MergeConflictRule }
	| { kind: 'settle'; settle: MergeSettlement; table: string };

const repoint = (table: string, column: string, onConflict: MergeConflictRule): MergeStep => ({
	kind: 'repoint',
	table,
	column,
	onConflict
});
const settle = (settlement: MergeSettlement, table: string): MergeStep => ({
	kind: 'settle',
	settle: settlement,
	table
});

/** In the order it runs. Table and column names are the database's (docs/dev/03). */
export const MERGE_PLAN: readonly MergeStep[] = [
	settle('move-journal-subjects', 'journal_entry'),
	repoint('journal_entry', 'contact_id', 'cannot-collide'),
	repoint('journal_subject', 'contact_id', 'survivor-keeps'),
	settle('drop-links-between-the-two', 'relationship'),
	settle('move-links-in-stored-order', 'relationship'),
	repoint('relationship', 'from_contact_id', 'survivor-keeps'),
	repoint('relationship', 'to_contact_id', 'survivor-keeps'),
	settle('drop-memberships-survivor-has', 'circle_membership'),
	repoint('circle_membership', 'contact_id', 'cannot-collide'),
	// One cut per person and group photo: the merged record's cuts arrive as photos of their own.
	settle('turn-merged-cuts', 'photo'),

	repoint('note_mention', 'contact_id', 'survivor-keeps'),
	repoint('journal_mention', 'contact_id', 'survivor-keeps'),
	settle('rewrite-mention-tokens', 'note'),
	repoint('interaction_participant', 'contact_id', 'survivor-keeps'),
	repoint('contact_tag', 'contact_id', 'survivor-keeps'),
	// A home both lived in keeps the survivor; the merged record's homes become theirs.
	repoint('home_member', 'contact_id', 'survivor-keeps'),
	// One Immich link per person: a survivor that has one keeps it (docs/dev/02 §2.24.5).
	repoint('immich_link', 'contact_id', 'survivor-keeps'),
	// An ignored proposal follows the person; the survivor's own record of a pair wins.
	repoint('immich_ignore', 'contact_id', 'survivor-keeps'),
	// Cards are keyed by their source, so the survivor's own links never collide with these.
	repoint('contact_source_link', 'contact_id', 'cannot-collide'),

	repoint('contact_field', 'contact_id', 'cannot-collide'),
	repoint('note', 'contact_id', 'cannot-collide'),
	repoint('interaction', 'contact_id', 'cannot-collide'),
	settle('drop-survivor-from-own-interactions', 'interaction_participant'),
	settle('drop-merged-birthday-survivor-has', 'important_date'),
	repoint('important_date', 'contact_id', 'cannot-collide'),
	settle('unlink-merged-duplicate-group-ideas', 'gift'),
	repoint('gift', 'contact_id', 'cannot-collide'),
	// Who gives a gift follows the survivor too (§2.25.12).
	repoint('gift', 'giver_contact_id', 'cannot-collide'),
	settle('drop-givers-of-own-gifts', 'gift'),
	// The givers beside the first follow the survivor as well.
	repoint('gift_co_giver', 'contact_id', 'cannot-collide'),
	settle('drop-repeated-co-givers', 'gift_co_giver'),
	// A survivor with an entry of their own keeps it; the merged record's goes with it (§2.25.18).
	repoint('gift_occasion_person', 'contact_id', 'survivor-keeps'),
	repoint('todo', 'contact_id', 'cannot-collide'),
	repoint('activity_idea', 'contact_id', 'cannot-collide'),
	repoint('photo', 'contact_id', 'cannot-collide'),
	repoint('activity_log', 'contact_id', 'cannot-collide'),
	// A member who said "I am this person" follows the record that survives the merge.
	repoint('user', 'self_contact_id', 'cannot-collide')
];

/** Person columns a merge deliberately leaves; they go with the merged record by foreign key, or name a record that is gone. */
export const MERGE_LEAVES_BEHIND: readonly { table: string; column: string; why: string }[] = [
	{
		table: 'suggestion_dismissal',
		column: 'pair_key',
		why: 'a declined suggestion names the pair it was declined for; the survivor makes a different pair and is asked afresh'
	},
	{
		table: 'nextcloud_conflict',
		column: 'contact_id',
		why: 'a waiting sync conflict compared the card with the merged record; the survivor is written onto the card at the next sync, and a card still saying otherwise asks again'
	}
];

/** A merge into a private survivor would hide everything written about a shared record from everyone else (docs/dev/02 §2.2). */
export function mergeKeepsRecordsInView(keep: Visibility, mergedAway: Visibility): boolean {
	return !(keep === 'private' && mergedAway === 'shared');
}

/** A private record folded into a shared one: what it holds becomes visible to the whole household (docs/dev/02 §2.2). */
export function mergeRevealsPrivate(keep: Visibility, mergedAway: Visibility): boolean {
	return keep === 'shared' && mergedAway === 'private';
}

/** Raised until the admin confirms that the private record's shared contents will show to everyone. */
export class MergeRevealsPrivateError extends TranslatableError {
	constructor(keep: string, mergedAway: string) {
		super(phrase('errors.merge.revealsPrivate', { keep, mergedAway }), 'MergeRevealsPrivateError');
	}
}

/** The pair `mergeKeepsRecordsInView` refuses, named so the admin knows which to change. */
export class MergeWouldHideRecordsError extends TranslatableError {
	constructor(keep: string, mergedAway: string) {
		super(phrase('errors.merge.wouldHide', { keep, mergedAway }), 'MergeWouldHideRecordsError');
	}
}
