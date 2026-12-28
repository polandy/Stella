import type { GiftOccasionPreset } from '../gifts/gifts';
import type { ComposerReading } from '../stream/composer-reading';
import { foldName } from '../immich/match';
import { isGuessed, isNewPersonId, type PersonChoice } from './people';
import type { PersonChange } from './person-change';
import {
	isPersonRecord,
	removes,
	standsAlone,
	type CommandFrame,
	type Proposal,
	type SortedOut
} from './proposals';
import { insteadOf, markingIdea } from './record-proposals';
import { unknownLines, waitingForCircles, withCircleRows } from './review-circles';
import { alongsideOf, besideOf, filedBy } from './review-beside';
import { withoutAlone } from './review-edits';
export { unknownLines };
import { changeOf, fieldKey, sortedNow, weighedFor } from './review-records';

import {
	addCommandOf,
	choiceKey,
	isLacking,
	newPeopleOf,
	personOf,
	recordedOf,
	type NewPerson,
	type SetCommand
} from './review-people';

export { fieldKey, newPeopleOf, personOf };
export {
	notYetShown,
	suggestionCount,
	momentPeople,
	type MomentPeopleInput,
	type NewPerson,
	type SetCommand
} from './review-people';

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
	/** Rows that never start ticked (`startsUnticked`) and that the member ticked. */
	picked: readonly string[];
	/** Days the member picked, by key; `''` for a death whose day they took out. */
	days: Readonly<Record<string, string>>;
	/** The occasion the member chose for a given gift, by key; null is none. */
	occasions: Readonly<Record<string, GiftOccasionPreset | null>>;
	/** Rows of a change to a record that found none, which the member turned into the gift idea or the to-do instead. */
	instead: readonly string[];
	/** The member's own tick on the moment row; null leaves it to `preview.ts`. */
	momentChoice: boolean | null;
	/** What the record says now, by key, for the rows a save found changed meanwhile; null is gone. */
	current: Readonly<Record<string, string | null>>;
	/** Why the last save refused a row, by key. */
	refused: Readonly<Record<string, string>>;
	/** The unknown circles to join that the member said to create, by the join's key. */
	created: readonly string[];
	/** By new person: who of that name a save found on record meanwhile. */
	found: Readonly<Record<string, readonly string[]>>;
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
	/** Those a group is for beside the person, or those giving beside the giver, as the member settled them. */
	alongside: { choice: PersonChoice; key: string }[];
	/** The other end of a link, as the member settled it, and what `settledAs` knows them by. */
	otherEnd: { choice: PersonChoice; key: string } | null;
	ticked: boolean;
	/** The guessed person already holds this: the row stays so another can be picked. */
	nothingNew: boolean;
	/** Whether Save files it: its person known, no giver open, and its text not emptied (a birthday has none). */
	savable: boolean;
	/** A new person it names is not being added. */
	lacksNew: boolean;
	/** The circle it joins is made by a row that is not saved. */
	lacksCircle: boolean;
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
	instead: [],
	occasions: {},
	momentChoice: null,
	current: {},
	refused: {},
	created: [],
	found: {}
});

/** The answer as the save found the record, so a changed row shows what is there now. */
function withRecordsNow(review: Review, stale: Unwritten['stale']): SortedOut {
	const rows = rowsOf(review);
	return stale.reduce((sorted, { key, current }) => {
		const row = rows.find((one) => one.key === key);
		return row ? sortedNow(sorted, row, current) : sorted;
	}, review.sorted);
}

/** Who of a new person's name is there now: the name becomes the question who is meant. */
function foundNow(review: Review, stale: Unwritten['stale']) {
	const named = stale.filter(({ key }) => isNewPersonId(key));
	const isNamed = (id: string) => named.some(({ key }) => key === id);
	return {
		found: Object.fromEntries([
			...Object.entries(review.found).filter(([id]) => !isNamed(id)),
			...named.flatMap(({ key, current }) => (current ? [[key, current.split(' ')] as const] : []))
		]),
		settled: Object.fromEntries(Object.entries(review.settled).filter(([, id]) => !isNamed(id)))
	};
}

/** A changed row is unticked and shows what is there now; a refused one says why. */
export const unwritten = (review: Review, { stale, refused }: Unwritten): Review => ({
	...review,
	...foundNow(review, stale),
	sorted: withRecordsNow(review, stale),
	picked: review.picked.filter((key) => !stale.some((item) => item.key === key)),
	unticked: [...new Set([...review.unticked, ...stale.map((item) => item.key)])],
	current: {
		...review.current,
		...Object.fromEntries(stale.map(({ key, current }) => [key, current]))
	},
	refused: refused ? { [refused.key]: refused.reason } : {}
});

/** The giver as the member settled it; none once they said so, or when it turns out to be the one who gets the gift. */
function giverIn(review: Review, proposal: Proposal, person: PersonChoice): PersonChoice | null {
	if (!proposal.giver || review.noGivers.includes(foldName(choiceKey(proposal.giver)))) return null;
	const giver = personOf(review, proposal.giver);
	if (giver.status === 'open') return giver;
	return person.status === 'known' && person.id === giver.id ? null : giver;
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
	other: PersonChoice | null,
	change: PersonChange,
	added: readonly NewPerson[],
	{ giver, alongside }: { giver: PersonChoice | null; alongside: ReviewRow['alongside'] }
): ReviewRow[] {
	const { key } = proposal;
	const sure = !isGuessed(proposal.person) && !(proposal.other && isGuessed(proposal.other));
	const nothingNew = change.blocked === 'onRecord' || change.blocked === 'gone';
	if (nothingNew && person.status === 'known' && sure) if (!isTouched(review, key)) return [];
	const lacksNew = [person, other, giver, ...alongside.map((one) => one.choice)].some((one) =>
		isLacking(added, one)
	);
	const open = [giver, ...alongside.map((one) => one.choice)].some((one) => one?.status === 'open');
	return [
		{
			...proposal,
			change,
			person,
			personKey: choiceKey(proposal.person),
			giver,
			// Ruled out on an assignment, the field stays so that somebody is picked.
			giverKey:
				(giver || proposal.kind === 'giftAssign') && proposal.giver
					? choiceKey(proposal.giver)
					: null,
			alongside,
			otherEnd:
				(other && proposal.other && { choice: other, key: choiceKey(proposal.other) }) ?? null,
			ticked: startsUnticked(review, proposal, change)
				? review.picked.includes(key)
				: !review.unticked.includes(key),
			nothingNew,
			savable: person.status === 'known' && change.command !== null && !lacksNew && !open,
			lacksNew,
			lacksCircle: false
		}
	];
}

/** A row that takes something off or puts a person away, or says what does not fit the record, waits for the member's tick. */
const startsUnticked = (review: Review, proposal: Proposal, change: PersonChange | null) =>
	removes(proposal) ||
	// *Archive instead* is the member's own tap.
	(proposal.kind === 'personArchive' && !review.instead.includes(proposal.key)) ||
	change?.action === 'relationship.remove' ||
	change?.link?.doubtful === true;

/** A change to a record the member turned into an addition, a gift given beside one idea marking it given. */
function shaped(review: Review, proposal: Proposal): Proposal {
	if (review.instead.includes(proposal.key)) return insteadOf(proposal) ?? proposal;
	const person = personOf(review, proposal.person);
	return markingIdea(proposal, person.status === 'known' ? person.id : null);
}

export function rowsOf(review: Review): ReviewRow[] {
	const added = newPeopleOf(review);
	const rows = withCircleRows(review).flatMap((one) => {
		const original = shaped(review, one);
		const nameOf = isPersonRecord(original.kind) ? recordedOf : personOf;
		const person = nameOf(review, original.person);
		const other = original.other ? nameOf(review, original.other) : null;
		const giver = giverIn(review, original, person);
		const alongside = alongsideOf(review, original, person, giver);
		const change = changeOf(review, original, person, other, besideOf(original, giver, alongside));
		if (change)
			return personRow(review, original, person, other, change, added, { giver, alongside });
		const weighed = weighedFor(original, person);
		if (weighed === null && !isGuessed(original.person)) return [];
		const nothingNew = weighed === null;
		const proposal = weighed ?? { ...original, previous: null };
		const text = review.edits[proposal.key] ?? proposal.text;
		const lacksNew = [person, giver, ...alongside.map((one) => one.choice)].some((one) =>
			isLacking(added, one)
		);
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
			alongside,
			coGivers: alongside.map(({ choice }) => choice),
			otherEnd: null,
			giverKey: original.giver ? choiceKey(original.giver) : null,
			ticked: !review.unticked.includes(proposal.key),
			nothingNew,
			savable:
				!nothingNew &&
				person.status === 'known' &&
				giver?.status !== 'open' &&
				alongside.every(({ choice }) => choice.status === 'known') &&
				!lacksNew &&
				(proposal.kind === 'birthday' || text.trim() !== ''),
			lacksNew,
			lacksCircle: false
		};
	});
	return waitingForCircles(rows);
}

const flipped = (keys: readonly string[], key: string) =>
	keys.includes(key) ? keys.filter((one) => one !== key) : [...keys, key];

/** A delete or a merge is saved alone: its tick takes every other one, and any other tick takes its. */
export function toggled(review: Review, key: string): Review {
	const rows = rowsOf(review);
	const row = rows.find((one) => one.key === key);
	if (row && standsAlone(row)) {
		if (review.picked.includes(key)) return withoutAlone(review);
		const others = [...rows, ...newPeopleOf(review)].map((one) => one.key);
		return {
			...review,
			picked: [key],
			unticked: [...new Set([...review.unticked, ...others.filter((one) => one !== key)])]
		};
	}
	const rest = withoutAlone(review);
	return row && startsUnticked(review, row, row.change)
		? { ...rest, picked: flipped(rest.picked, key) }
		: { ...rest, unticked: flipped(rest.unticked, key) };
}

export {
	addedInstead,
	circleCreated,
	swapped,
	chosenAs,
	datedAs,
	edited,
	fieldRestored,
	momentToggled,
	occasionAs,
	settledAs,
	withoutGiver
} from './review-edits';

export const isStale = (review: Review, body: string): boolean =>
	body.trim() !== review.text.trim();

/** New people first, then one command per ticked row Save can file, each named afresh by `newId`, under its row's key. */
export function commandsOf(
	review: Review,
	frame: Omit<CommandFrame, 'id'> & { newId: () => string }
): SetCommand[] {
	const { newId, issuedAt, visibility } = frame;
	const { keepFrom } = review.sorted;
	const framed = (): CommandFrame => ({ id: newId(), issuedAt, visibility, keepFrom });
	const added = newPeopleOf(review)
		.filter((person) => person.savable)
		.map((person) => addCommandOf(person, framed()));
	const filed = rowsOf(review).flatMap((row) =>
		row.ticked && row.savable && row.person.status === 'known'
			? filedBy(row, row.person.id, framed)
			: []
	);
	// What makes a circle goes before the rows that join it.
	return [...added, ...filed.filter((one) => one.as), ...filed.filter((one) => !one.as)];
}

/** Held back only for want of a person: `personless` once `momentPeople` gives one, or no moment is saved. */
export function withReviewAnchor(reading: ComposerReading, personless: boolean): ComposerReading {
	if (reading.blocked !== 'noPerson' || !personless) return reading;
	return { ...reading, blocked: null, canSave: true, asksAbout: false };
}
