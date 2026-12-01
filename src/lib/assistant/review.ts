import type { JsonCommand } from '../commands/commands';
import type { ComposerReading } from '../stream/composer-reading';
import { foldName } from '../immich/match';
import type { PersonChoice } from './people';
import { commandOf, type CommandFrame, type Proposal, type SortedOut } from './proposals';

/*
 * The member going through *Sort it out*'s proposals (docs/dev/02 §2.28.1): ticking, editing a
 * row's text, settling an open name, and what Save then files — the moment's people and one
 * command per ticked row. Everything starts ticked; the model's answer itself is never changed,
 * the member's choices lie over it. Pure and client-safe.
 */

export interface Review {
	/** The text as it was sorted; once the field says something else the proposals are stale. */
	text: string;
	sorted: SortedOut;
	unticked: readonly string[];
	/** Row texts the member changed, by key. */
	edits: Readonly<Record<string, string>>;
	/** Open names the member settled: the folded name to the person's id. */
	settled: Readonly<Record<string, string>>;
}

/** One proposal as the member sees it now. */
export interface ReviewRow extends Proposal {
	ticked: boolean;
	/** Whether Save files it: its person known and its text not emptied. */
	savable: boolean;
}

export type Primary = { kind: 'takeAll' } | { kind: 'save'; count: number };

export const reviewOf = (sorted: SortedOut, text: string): Review => ({
	text,
	sorted,
	unticked: [],
	edits: {},
	settled: {}
});

/** The choice with the member's settling laid over it. */
function personOf(review: Review, choice: PersonChoice): PersonChoice {
	if (choice.status === 'known') return choice;
	const id = review.settled[foldName(choice.said)];
	return id ? { status: 'known', id } : choice;
}

export function rowsOf(review: Review): ReviewRow[] {
	return review.sorted.proposals.map((proposal) => {
		const text = review.edits[proposal.key] ?? proposal.text;
		const person = personOf(review, proposal.person);
		return {
			...proposal,
			text,
			person,
			ticked: !review.unticked.includes(proposal.key),
			savable: person.status === 'known' && text.trim() !== ''
		};
	});
}

export const toggled = (review: Review, key: string): Review => ({
	...review,
	unticked: review.unticked.includes(key)
		? review.unticked.filter((k) => k !== key)
		: [...review.unticked, key]
});

export const allTicked = (review: Review): Review => ({ ...review, unticked: [] });

export const edited = (review: Review, key: string, text: string): Review => ({
	...review,
	edits: { ...review.edits, [key]: text }
});

/** `said` is `id` on every row and in the moment's people that said it. */
export const settledAs = (review: Review, said: string, id: string): Review => ({
	...review,
	settled: { ...review.settled, [foldName(said)]: id }
});

export const isStale = (review: Review, body: string): boolean =>
	body.trim() !== review.text.trim();

/** *Take all* while everything would be filed; otherwise how many items Save files, the moment one of them. */
export function primaryOf(review: Review): Primary {
	const rows = rowsOf(review);
	if (rows.length > 0 && rows.every((row) => row.ticked && row.savable)) return { kind: 'takeAll' };
	return { kind: 'save', count: 1 + rows.filter((row) => row.ticked && row.savable).length };
}

export interface MomentPeopleInput {
	/** The page's person, or null on Home. */
	anchorId: string | null;
	/** The people the text already links with `@`, in order. */
	referenced: readonly string[];
	/** The chips already beside the moment. */
	subjectIds: readonly string[];
	/** Whether the moment's audience may name the person (`allowedForAudience`). */
	allowed: (id: string) => boolean;
}

/**
 * Whom the moment is about once the proposals are taken: a moment that links nobody goes to the
 * first person the model recognised; everyone else it recognised joins the chips, unless the
 * moment's audience may not name them.
 */
export function momentPeople(
	review: Review,
	at: MomentPeopleInput
): { anchorId: string | null; subjectIds: string[] } {
	const known = [
		...new Set(
			review.sorted.people
				.map((choice) => personOf(review, choice))
				.flatMap((choice) => (choice.status === 'known' ? [choice.id] : []))
		)
	];
	const anchorId =
		at.anchorId ?? (at.referenced.length === 0 ? (known.find(at.allowed) ?? null) : null);
	const taken = new Set([...(anchorId ? [anchorId] : []), ...at.referenced]);
	const subjectIds = [...at.subjectIds];
	for (const id of known)
		if (!taken.has(id) && !subjectIds.includes(id) && at.allowed(id)) subjectIds.push(id);
	return { anchorId, subjectIds };
}

/** One command per ticked row Save can file, each named afresh by `newId`. */
export function spinOffsOf(
	review: Review,
	frame: Omit<CommandFrame, 'id'> & { newId: () => string }
): JsonCommand[] {
	return rowsOf(review).flatMap((row) =>
		row.ticked && row.savable && row.person.status === 'known'
			? [
					commandOf({ ...row, text: row.text.trim() }, row.person.id, {
						id: frame.newId(),
						issuedAt: frame.issuedAt,
						visibility: frame.visibility
					})
				]
			: []
	);
}

/**
 * A moment that names nobody is held back only for want of a person; once the proposals give it
 * one (`momentPeople`), it may be saved.
 */
export function withReviewAnchor(
	reading: ComposerReading,
	anchorId: string | null
): ComposerReading {
	if (reading.blocked !== 'noPerson' || anchorId === null) return reading;
	return { ...reading, blocked: null, canSave: true, saveHint: null };
}
