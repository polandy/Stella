import type { JsonCommand } from '../commands/commands';
import type { GiftOccasionPreset } from '../gifts/gifts';
import type { ComposerReading } from '../stream/composer-reading';
import { foldName } from '../immich/match';
import { isGuessed, type PersonChoice } from './people';
import type { PersonChange } from './person-change';
import { NOBODY } from './person-facts';
import {
	commandOf,
	datedProposal,
	isPersonChange,
	type CommandFrame,
	type ItemProposal,
	type Proposal,
	type SortedOut,
	type WeighedFact
} from './proposals';
import { changeOf, fieldKey, recordNow } from './review-records';

export { fieldKey };

// The model's answer is never changed, the member's choices lie over it (docs/dev/02 §2.28.1); what a row looks like is `preview.ts`.

export interface Review {
	/** The text as it was sorted; once the field says something else the proposals are stale. */
	text: string;
	sorted: SortedOut;
	unticked: readonly string[];
	/** Row texts the member changed, by key; a change to the person has one per field, by `fieldKey`. */
	edits: Readonly<Record<string, string>>;
	/** People the member picked: the folded `choiceKey` to the person's id. */
	settled: Readonly<Record<string, string>>;
	/** Givers the member said are none of the people offered, by folded `choiceKey`: their gifts name no giver. */
	noGivers: readonly string[];
	/** The member's answers to a row's choices, by `fieldKey`. */
	choices: Readonly<Record<string, string>>;
	/** Removing rows the member ticked; they never start ticked. */
	picked: readonly string[];
	/** Days the member picked, by key; `''` for a death whose day they took out. */
	days: Readonly<Record<string, string>>;
	/** The occasion the member chose for a given gift, by key; null is none. */
	occasions: Readonly<Record<string, GiftOccasionPreset | null>>;
	/** The member's own tick on the moment row; null leaves it to `preview.ts`. */
	momentChoice: boolean | null;
	/** What the record says now, by key, for the rows a save found changed meanwhile; null is gone. */
	current: Readonly<Record<string, string | null>>;
	/** Why the last save refused a row, by key. */
	refused: Readonly<Record<string, string>>;
}

/** What a save that wrote nothing says about the rows. */
export interface Unwritten {
	stale: readonly { key: string; current: string | null }[];
	refused: { key: string; reason: string } | null;
}

/** One proposal as the member sees it now. */
export interface ReviewRow extends Proposal {
	/** What a change to the person shows and sends; null for every other kind. */
	change: PersonChange | null;
	/** What `settledAs` and `withoutGiver` know the person and the giver by. */
	personKey: string;
	giverKey: string | null;
	ticked: boolean;
	/** The guessed person already holds this: the row stays so another can be picked. */
	nothingNew: boolean;
	/** Whether Save files it: its person known, no giver open, and its text not emptied (a birthday has none). */
	savable: boolean;
}

export const reviewOf = (sorted: SortedOut, text: string): Review => ({
	text,
	sorted,
	unticked: [],
	edits: {},
	settled: {},
	noGivers: [],
	days: {},
	choices: {},
	picked: [],
	occasions: {},
	momentChoice: null,
	current: {},
	refused: {}
});

/** The records as the save found them, so a changed row shows what is there now. */
function withRecordsNow(review: Review, stale: Unwritten['stale']): SortedOut {
	const rows = rowsOf(review);
	const records = { ...review.sorted.records };
	for (const { key, current } of stale) {
		const row = rows.find((one) => one.key === key);
		if (!row?.change || row.person.status !== 'known') continue;
		const { id } = row.person;
		records[id] = recordNow(records[id] ?? NOBODY, key, row.change, current);
	}
	return { ...review.sorted, records };
}

/** A changed row is unticked and shows what is there now; a refused one says why. */
export const unwritten = (review: Review, { stale, refused }: Unwritten): Review => ({
	...review,
	sorted: withRecordsNow(review, stale),
	picked: review.picked.filter((key) => !stale.some((item) => item.key === key)),
	unticked: [...new Set([...review.unticked, ...stale.map((item) => item.key)])],
	current: {
		...review.current,
		...Object.fromEntries(stale.map(({ key, current }) => [key, current]))
	},
	refused: refused ? { [refused.key]: refused.reason } : {}
});

/** What was written, else whom Stella took it for. */
const choiceKey = (choice: PersonChoice) =>
	choice.status === 'open' ? choice.said : (choice.said ?? choice.written ?? choice.id);

/** The choice with the member's pick laid over it; a picked one is no longer a corrected spelling. */
export function personOf(review: Review, choice: PersonChoice): PersonChoice {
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

const isTouched = (review: Review, key: string) =>
	key in review.days ||
	key in review.current ||
	[...Object.keys(review.edits), ...Object.keys(review.choices)].some((one) =>
		one.startsWith(fieldKey(key, ''))
	);

/** A change to the person: gone from the list when it says nothing new of whom Stella is sure of. */
function personRow(
	review: Review,
	proposal: Proposal,
	person: PersonChoice,
	change: PersonChange
): ReviewRow[] {
	const { key } = proposal;
	const nothingNew = change.blocked === 'onRecord' || change.blocked === 'gone';
	if (nothingNew && person.status === 'known' && !isGuessed(proposal.person))
		if (!isTouched(review, key)) return [];
	return [
		{
			...proposal,
			change,
			person,
			personKey: choiceKey(proposal.person),
			giverKey: null,
			ticked: removes(proposal) ? review.picked.includes(key) : !review.unticked.includes(key),
			nothingNew,
			savable: person.status === 'known' && change.command !== null
		}
	];
}

const removes = ({ kind }: Pick<Proposal, 'kind'>) => kind === 'contactRemove';

export function rowsOf(review: Review): ReviewRow[] {
	return review.sorted.proposals.flatMap((original) => {
		const person = personOf(review, original.person);
		const change = changeOf(review, original, person);
		if (change) return personRow(review, original, person, change);
		const weighed = weighedFor(original, person);
		if (weighed === null && !isGuessed(original.person)) return [];
		const nothingNew = weighed === null;
		const proposal = weighed ?? { ...original, previous: null };
		const text = review.edits[proposal.key] ?? proposal.text;
		const giver = giverIn(review, original, person);
		return {
			...proposal,
			change: null,
			text,
			day: review.days[proposal.key] ?? proposal.day,
			occasion:
				proposal.key in review.occasions
					? (review.occasions[proposal.key] ?? null)
					: proposal.occasion,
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

const flipped = (keys: readonly string[], key: string) =>
	keys.includes(key) ? keys.filter((one) => one !== key) : [...keys, key];

export const toggled = (review: Review, key: string): Review =>
	review.sorted.proposals.some((proposal) => proposal.key === key && removes(proposal))
		? { ...review, picked: flipped(review.picked, key) }
		: { ...review, unticked: flipped(review.unticked, key) };

export const chosenAs = (review: Review, field: string, value: string): Review => ({
	...review,
	choices: { ...review.choices, [field]: value }
});

/** `now` is what the row showed, which may be the default. */
export const momentToggled = (review: Review, now: boolean): Review => ({
	...review,
	momentChoice: !now
});

/** A title is one line, though its field wraps. */
export const edited = (review: Review, key: string, text: string): Review => ({
	...review,
	edits: { ...review.edits, [key]: text.replace(/[\r\n]+/g, ' ') }
});

/** `key` is `id` on every row and in the moment's people that carry it: a name as written, or whom Stella took it for. */
export const settledAs = (review: Review, key: string, id: string): Review => ({
	...review,
	settled: { ...review.settled, [foldName(key)]: id },
	noGivers: review.noGivers.filter((none) => none !== foldName(key)),
	// What was found on record was another person's.
	current: {},
	refused: {}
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

/** One override put back as `earlier` had it, absent included: an editor left with Escape pins nothing. */
export function fieldRestored(
	review: Review,
	earlier: Review,
	key: string,
	field: 'edits' | 'days'
): Review {
	const { [key]: _dropped, ...others } = review[field];
	const was = earlier[field][key];
	return { ...review, [field]: was === undefined ? others : { ...others, [key]: was } };
}

export const occasionAs = (
	review: Review,
	key: string,
	occasion: GiftOccasionPreset | null
): Review => ({
	...review,
	occasions: { ...review.occasions, [key]: occasion }
});

export const isStale = (review: Review, body: string): boolean =>
	body.trim() !== review.text.trim();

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

const isItem = (row: Proposal): row is ItemProposal => !isPersonChange(row.kind);

/** The command a savable row becomes for the person it is about. */
function sentBy(row: ReviewRow, contactId: string, frame: CommandFrame): JsonCommand {
	if (isItem(row)) return commandOf({ ...row, text: row.text.trim() }, contactId, frame);
	if (!row.change?.command) throw new Error(`Row ${row.key} has nothing to send`);
	return { id: frame.id, issuedAt: frame.issuedAt, ...row.change.command };
}

/** One command per ticked row Save can file, each named afresh by `newId`, under its row's key. */
export function commandsOf(
	review: Review,
	frame: Omit<CommandFrame, 'id'> & { newId: () => string }
): { key: string; command: JsonCommand }[] {
	return rowsOf(review).flatMap((row) =>
		row.ticked && row.savable && row.person.status === 'known'
			? [
					{
						key: row.key,
						command: sentBy(row, row.person.id, {
							id: frame.newId(),
							issuedAt: frame.issuedAt,
							visibility: frame.visibility
						})
					}
				]
			: []
	);
}

/** Held back only for want of a person: `personless` once `momentPeople` gives one, or no moment is saved. */
export function withReviewAnchor(reading: ComposerReading, personless: boolean): ComposerReading {
	if (reading.blocked !== 'noPerson' || !personless) return reading;
	return { ...reading, blocked: null, canSave: true, saveHint: null };
}
