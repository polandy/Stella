import { foldName } from '../immich/match';
import type { When } from '../when/when';
import { slips } from './people';

// Which record of a person a text means (docs/dev/02 §2.28.13): every word of the shorter text is in the other, one slip per word from four letters on.

export type RecordKind = 'gift' | 'todo' | 'plan' | 'note' | 'date' | 'stock';
/** Where a record stands: an idea or an open to-do, a gift bought and put away, or done, given or received. */
export type RecordStage = 'open' | 'bought' | 'done';

/** What a change to a record keeps of it, and what a stock item allows one person; only the fields its kind has. */
export interface RecordContent {
	note?: string | null;
	url?: string | null;
	visibility?: 'shared' | 'private';
	when?: When | null;
	value?: number | null;
	givenOn?: string | null;
	occasion?: string | null;
	/** Kept from the person it is for, or with whom. */
	hidden?: boolean | undefined;
	/** Who gives a gift so far, the household and somebody unseen by the marks below. */
	givers?: string[];
	dueOn?: string | null;
	booked?: boolean;
	/** A stock item: its free pieces, whether this person holds an open one, and whether they have a birthday on record. */
	free?: number;
	held?: boolean;
	born?: boolean;
}

export const GIVER_US = '@us';
export const GIVER_UNSEEN = '@unseen';

/** The givers a record says, the marks among them in words. */
export const giverWords = (said: string, us: string, unseen: string) =>
	said
		.split(', ')
		.map((one) => (one === GIVER_US ? us : one === GIVER_UNSEEN ? unseen : one))
		.join(', ');

/** One record of a person as the member may see it, sent with a proposal that may mean it. */
export interface RecordEntry {
	id: string;
	kind: RecordKind;
	/** What it says; a yearly date without a label by its kind. */
	title: string;
	stage: RecordStage;
	/** The household's day it was noted, `YYYY-MM-DD`. */
	notedOn: string;
	/** The day it was done, given or received; null while open or bought. */
	doneOn: string | null;
	/** Whether the member wrote it; only a note's author may change or remove it. */
	mine: boolean;
	/** The author's name where the member did not write it. */
	author: string | null;
	/** Other words it is known by: a note's title, an unlabelled anniversary's other names. */
	also: string | null;
	content?: RecordContent;
	/** Set while a yearly date has no label and its title is the raw kind, which the screen must translate. */
	kindOnly?: true;
}

/** The catalogue key of a yearly date's kind. */
export const dateKindKey = (kind: string) =>
	kind === 'birthday' || kind === 'anniversary'
		? (`contact.dateKind.${kind}` as const)
		: ('contact.dateKind.custom' as const);

/** How the picker names a record: an unlabelled yearly date by its translated kind, any other by its title. */
export const recordLabel = (
	{ title, kindOnly }: Pick<RecordEntry, 'title' | 'kindOnly'>,
	t: (key: ReturnType<typeof dateKindKey>) => string
) => (kindOnly ? t(dateKindKey(title)) : title);

/** What a yearly date is called: its label, else its kind. */
export const dateTitleOf = ({ label, kind }: { label: string | null; kind: string }) =>
	label ?? kind;

/** From so many letters on a word may hold a slip. */
const SLIP_FROM = 4;

const isNear = (a: string, b: string) =>
	a === b || (Math.min(a.length, b.length) >= SLIP_FROM && slips(a, b) <= 1);

const wordsOf = (text: string) => foldName(text).split(' ').filter(Boolean);

/** Whether every word of the shorter text is in the other; a text without words fits nothing. */
export function titleFits(said: string, title: string): boolean {
	const one = wordsOf(said);
	const other = wordsOf(title);
	if (one.length === 0 || other.length === 0) return false;
	const [fewer, more] = one.length <= other.length ? [one, other] : [other, one];
	return fewer.every((word) => more.some((candidate) => isNear(word, candidate)));
}

/** The records of `kind` in one of `stages` that `said` names, in the order given. */
export function findRecords(
	entries: readonly RecordEntry[],
	said: string,
	stages: readonly RecordStage[],
	kind: RecordKind
): RecordEntry[] {
	return entries.filter(
		(one) =>
			one.kind === kind &&
			stages.includes(one.stage) &&
			(titleFits(said, one.title) || (one.also !== null && titleFits(said, one.also)))
	);
}
