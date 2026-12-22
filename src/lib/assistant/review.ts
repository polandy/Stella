import type { JsonCommand } from '../commands/commands';
import type { ComposerReading } from '../stream/composer-reading';
import { foldName } from '../immich/match';
import { PERSON_FACT_KINDS } from './person-facts';
import { isGuessed, type PersonChoice } from './people';
import {
	commandOf,
	datedProposal,
	type CommandFrame,
	type Proposal,
	type SortedOut,
	type WeighedFact
} from './proposals';

// Every row starts ticked, the moment too unless the text only states person facts (§2.28.1); the model's answer is never changed, the member's choices lie over it (docs/dev/02 §2.28.1).

export interface Review {
	/** The text as it was sorted; once the field says something else the proposals are stale. */
	text: string;
	sorted: SortedOut;
	unticked: readonly string[];
	/** Row texts the member changed, by key. */
	edits: Readonly<Record<string, string>>;
	/** People the member picked: the folded `choiceKey` to the person's id. */
	settled: Readonly<Record<string, string>>;
	/** Givers the member said are none of the people offered, by folded `choiceKey`: their gifts name no giver. */
	noGivers: readonly string[];
	/** Days the member picked for a given gift, by key. */
	days: Readonly<Record<string, string>>;
	/** Whether Save files the moment itself as well as the ticked rows. */
	momentTicked: boolean;
}

/** One proposal as the member sees it now. */
export interface ReviewRow extends Proposal {
	/** What `settledAs` and `withoutGiver` know the person and the giver by. */
	personKey: string;
	giverKey: string | null;
	ticked: boolean;
	/** The guessed person already holds this: the row stays so another can be picked. */
	nothingNew: boolean;
	/** Whether Save files it: its person known, no giver open, and its text not emptied (a birthday has none). */
	savable: boolean;
}

export type Primary = { kind: 'takeAll' } | { kind: 'save'; count: number };

/** Whether the text only states person facts: then a journal entry would say nothing more. */
const onlyFacts = (sorted: SortedOut) =>
	sorted.proposals.length > 0 &&
	sorted.proposals.every((proposal) => PERSON_FACT_KINDS.includes(proposal.kind));

export const reviewOf = (sorted: SortedOut, text: string): Review => ({
	text,
	sorted,
	unticked: [],
	edits: {},
	settled: {},
	noGivers: [],
	days: {},
	momentTicked: !onlyFacts({
		...sorted,
		proposals: sorted.proposals.filter(
			({ person, byCandidate }) => !(person.status === 'known' && byCandidate?.[person.id] === null)
		)
	})
});

/** What was written, else whom Stella took it for. */
const choiceKey = (choice: PersonChoice) =>
	choice.status === 'open' ? choice.said : (choice.said ?? choice.written ?? choice.id);

/** The choice with the member's pick laid over it; a picked one is no longer a corrected spelling. */
function personOf(review: Review, choice: PersonChoice): PersonChoice {
	const id = review.settled[foldName(choiceKey(choice))];
	if (!id) return choice;
	const { candidateIds } = choice;
	return candidateIds?.length ? { status: 'known', id, candidateIds } : { status: 'known', id };
}

/** The giver as the member settled it; none once they said so, or when it turns out to be the one who gets the gift. */
function giverIn(review: Review, proposal: Proposal, person: PersonChoice): PersonChoice | null {
	if (!proposal.giver || review.noGivers.includes(foldName(choiceKey(proposal.giver)))) return null;
	const giver = personOf(review, proposal.giver);
	if (giver.status === 'open') return giver;
	return person.status === 'known' && person.id === giver.id ? null : giver;
}

/** A proposal on someone picked takes their weighing; null when it tells them nothing new. */
function weighedFor(proposal: Proposal, person: PersonChoice): WeighedFact | null {
	if (person.status !== 'known') return proposal;
	if (proposal.byCandidate && person.id in proposal.byCandidate)
		return proposal.byCandidate[person.id] ?? null;
	if (proposal.person.status !== 'known' || proposal.person.id === person.id) return proposal;
	// Nobody weighed this one: the first person's old value and birthday are not theirs.
	const unweighed = { ...proposal, previous: null };
	if (proposal.dated) return datedProposal(unweighed, null, proposal.dated.today);
	return proposal.when === null ? unweighed : { ...unweighed, day: null };
}

export function rowsOf(review: Review): ReviewRow[] {
	return review.sorted.proposals.flatMap((original) => {
		const person = personOf(review, original.person);
		const weighed = weighedFor(original, person);
		if (weighed === null && !isGuessed(original.person)) return [];
		const nothingNew = weighed === null;
		const proposal = weighed ?? { ...original, previous: null };
		const text = review.edits[proposal.key] ?? proposal.text;
		const giver = giverIn(review, original, person);
		return {
			...proposal,
			text,
			day: review.days[proposal.key] ?? proposal.day,
			person,
			giver,
			personKey: choiceKey(original.person),
			giverKey: original.giver ? choiceKey(original.giver) : null,
			ticked: !review.unticked.includes(proposal.key),
			nothingNew,
			savable:
				!nothingNew &&
				person.status === 'known' &&
				giver?.status !== 'open' &&
				(proposal.kind === 'birthday' || text.trim() !== '')
		};
	});
}

export const toggled = (review: Review, key: string): Review => ({
	...review,
	unticked: review.unticked.includes(key)
		? review.unticked.filter((k) => k !== key)
		: [...review.unticked, key]
});

export const allTicked = (review: Review): Review => ({
	...review,
	unticked: [],
	momentTicked: true
});

export const momentToggled = (review: Review): Review => ({
	...review,
	momentTicked: !review.momentTicked
});

/** Photos belong to the moment, so while any are attached the moment is saved whatever its tick says. */
export const withPhotos = (review: Review, photoCount: number): Review =>
	photoCount > 0 && !review.momentTicked ? { ...review, momentTicked: true } : review;

/** A title is one line, though its field wraps. */
export const edited = (review: Review, key: string, text: string): Review => ({
	...review,
	edits: { ...review.edits, [key]: text.replace(/[\r\n]+/g, ' ') }
});

/** `key` is `id` on every row and in the moment's people that carry it: a name as written, or whom Stella took it for. */
export const settledAs = (review: Review, key: string, id: string): Review => ({
	...review,
	settled: { ...review.settled, [foldName(key)]: id }
});

/** The giver known by `key` gives nothing here: their gifts are filed without a giver. */
export const withoutGiver = (review: Review, key: string): Review => ({
	...review,
	noGivers: [...review.noGivers, foldName(key)]
});

export const datedAs = (review: Review, key: string, day: string): Review => ({
	...review,
	days: { ...review.days, [key]: day }
});

export const isStale = (review: Review, body: string): boolean =>
	body.trim() !== review.text.trim();

/** *Take all* while everything would be filed, the moment too; otherwise how many items Save files, the moment one of them when ticked. */
export function primaryOf(review: Review): Primary {
	const rows = rowsOf(review).filter((row) => !row.nothingNew);
	const filed = rows.filter((row) => row.ticked && row.savable).length;
	if (review.momentTicked && rows.length > 0 && filed === rows.length) return { kind: 'takeAll' };
	return { kind: 'save', count: (review.momentTicked ? 1 : 0) + filed };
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

/** A moment linking nobody goes to the first person recognised; the others join the chips unless the audience may not name them. */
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

/** Held back only for want of a person; once `momentPeople` gives one, it may be saved. */
export function withReviewAnchor(
	reading: ComposerReading,
	anchorId: string | null
): ComposerReading {
	if (reading.blocked !== 'noPerson' || anchorId === null) return reading;
	return { ...reading, blocked: null, canSave: true, saveHint: null };
}
