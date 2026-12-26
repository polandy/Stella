import * as v from 'valibot';

// How much stands on a person, by kind (docs/dev/02 §2.28.14): what a delete loses and a merge brings across, as the member sees it.

/** The kinds counted, in the order they are named. */
export const RECORD_COUNT_KINDS = [
	'moment',
	/** About somebody else too, so it outlives the person. */
	'sharedMoment',
	'note',
	'interaction',
	'photo',
	/** Of a moment about somebody else too, so it stays with that moment. */
	'sharedPhoto',
	'date',
	'field',
	'relationship',
	'circle',
	'tag',
	'gift',
	'giftIdea',
	'todo',
	'plan'
] as const;
export type RecordCountKind = (typeof RECORD_COUNT_KINDS)[number];
export type RecordCounts = Record<RecordCountKind, number>;

const Count = v.optional(v.pipe(v.number(), v.integer(), v.minValue(0)), 0);

/** What a delete or a merge is weighed by: how a person is seen, since when, and what stands on them. */
export interface PersonStanding {
	visibility: 'shared' | 'private';
	createdAt: number;
	/** Only what the member may see; what others keep private is never told. */
	counts: RecordCounts;
}

/** A kind left out counts none. */
export const RecordCountsSchema = v.object({
	moment: Count,
	sharedMoment: Count,
	note: Count,
	interaction: Count,
	photo: Count,
	sharedPhoto: Count,
	date: Count,
	field: Count,
	relationship: Count,
	circle: Count,
	tag: Count,
	gift: Count,
	giftIdea: Count,
	todo: Count,
	plan: Count
} satisfies Record<RecordCountKind, typeof Count>);

export const NO_RECORDS: RecordCounts = v.parse(RecordCountsSchema, {});

export const totalOf = (counts: RecordCounts): number =>
	RECORD_COUNT_KINDS.reduce((sum, kind) => sum + counts[kind], 0);

/** The counts as one text, the same for the same counts. */
export const countsValue = (counts: RecordCounts): string =>
	JSON.stringify(Object.fromEntries(RECORD_COUNT_KINDS.map((kind) => [kind, counts[kind]])));

const CountsText = v.pipe(v.string(), v.parseJson(), RecordCountsSchema);

/** Null for a text that holds no counts. */
export function readCounts(value: string | null): RecordCounts | null {
	const read = v.safeParse(CountsText, value);
	return read.success ? read.output : null;
}
