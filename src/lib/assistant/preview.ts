import { foldName } from '../immich/match';
import type { GiftOccasionPreset } from '../gifts/gifts';
import type { PersonChoice } from './people';
import type { Action } from './reading';
import type { JsonCommand } from '../commands/commands';
import type { CommandFrame } from './proposals';
import { commandsOf, momentPeople, personOf, rowsOf, type Review, type ReviewRow } from './review';

// What each change shows before anything is written (docs/dev/02 §2.28.1): rows in their order, what each replaces and what blocks it.

export type Risk = 'adds' | 'changes' | 'removes';
/** Why a row cannot be saved: an open person or giver, nothing new, an emptied field, or nobody for the moment. */
export type Blocked = 'person' | 'giver' | 'onRecord' | 'empty' | 'noPerson';

export type FieldName =
	'title' | 'from' | 'occasion' | 'date' | 'fact' | 'task' | 'due' | 'kind' | 'label' | 'school';

export type FieldEdit =
	| { type: 'text' }
	| {
			type: 'day';
			day: string;
			/** The same day in the years offered; empty when no year is open. */
			years: readonly string[];
			/** The household's today, for a day whose distance is told. */
			today: string | null;
			/** A yearly day may leave its year open. */
			yearless: boolean;
	  }
	| {
			type: 'person';
			choice: PersonChoice | null;
			/** What `settledAs` and `withoutGiver` know them by. */
			key: string;
			given: boolean;
			exclude: string | undefined;
	  }
	| { type: 'choice' };

export interface PreviewField {
	name: FieldName;
	/** Null when nothing is replaced. */
	before: string | null;
	/** As stored: text, a day, a year, an occasion or a person's id, empty for none. */
	after: string;
	/** Null when the value cannot be changed here. */
	edit: FieldEdit | null;
}

export type Effect =
	| { type: 'given'; personId: string }
	| { type: 'keptWith'; personIds: string[]; open: string[]; also: boolean }
	| { type: 'noPerson'; open: boolean }
	| { type: 'onlyChanges' }
	| { type: 'onlyRemovals' };

export interface PreviewRow {
	key: string;
	action: SetAction | 'moment';
	person: { choice: PersonChoice; key: string } | null;
	fields: PreviewField[];
	effects: Effect[];
	risk: Risk;
	/** The member's tick or the default; a blocked row shows none. */
	ticked: boolean;
	/** Its tick cannot be changed. */
	locked: boolean;
	blockedBy: Blocked | null;
	/** A save found the value changed meanwhile, or why the last one refused this row. */
	changed?: boolean;
	refused?: string | null;
}

export interface PreviewContext {
	/** Photos belong to the moment, so while any are attached it stays ticked. */
	photos: number;
	anchorId: string | null;
	referenced: readonly string[];
	subjectIds: readonly string[];
	allowed: (id: string) => boolean;
}

/** Every change a row can be today, with the field the server compares with the record (§2.28.5). */
const COMPARED = {
	'gift.given': 'title',
	'gift.idea': 'title',
	'note.add': 'fact',
	'todo.add': 'task',
	'plan.add': 'title',
	'date.add': 'date',
	'birthday.set': 'date',
	'school.set': 'school'
} as const satisfies Partial<Record<Action, FieldName>>;
export type SetAction = keyof typeof COMPARED;

export const MOMENT_KEY = 'moment';

/** The most rows one save takes, the moment not counted; the server's limit (§2.28.5). */
export const MAX_SET_ITEMS = 30;

/** Unticked once every other row corrects or removes something. */
export const momentDefault = (risks: readonly Risk[]): boolean =>
	risks.length === 0 || risks.includes('adds');

/** The moment is the last of the rows that add or change; the removing ones follow it. */
export function arranged(changes: readonly PreviewRow[], moment: PreviewRow): PreviewRow[] {
	return [
		...changes.filter((row) => row.risk !== 'removes'),
		moment,
		...changes.filter((row) => row.risk === 'removes')
	];
}

/** The rows Save files. */
export const countOf = (rows: readonly PreviewRow[]): number =>
	rows.filter((row) => row.ticked && !row.blockedBy).length;

/** Rows filed although the moment is not: left out, or nobody it may name. Photos are the moment's, so they keep it. */
export const savesRowsAlone = (rows: readonly PreviewRow[], photos: number): boolean =>
	photos === 0 &&
	countOf(rows) > 0 &&
	!rows.some((row) => row.action === 'moment' && row.ticked && !row.blockedBy);

/** The ticked rows that go into the change set. */
export const setCountOf = (rows: readonly PreviewRow[]): number =>
	countOf(rows.filter((row) => row.action !== 'moment'));

/** `expect` is the *before* the row showed; null when nothing is replaced. */
export interface SetItem {
	key: string;
	command: JsonCommand;
	expect: string | null;
}

const expected = ({ action, fields }: PreviewRow): string | null =>
	action === 'moment'
		? null
		: (fields.find((one) => one.name === COMPARED[action])?.before ?? null);

/** Each ticked row's command with what it expects to find. */
export function setItemsOf(
	review: Review,
	rows: readonly PreviewRow[],
	frame: Omit<CommandFrame, 'id'> & { newId: () => string }
): SetItem[] {
	return commandsOf(review, frame).map(({ key, command }) => {
		const row = rows.find((one) => one.key === key);
		if (!row) throw new Error(`No preview row for ${key}`);
		return { key, command, expect: expected(row) };
	});
}

/** The rows waiting for a member to say who is meant. */
export const openQuestionsOf = (rows: readonly PreviewRow[]): number =>
	rows.filter((row) => row.blockedBy === 'person' || row.blockedBy === 'giver').length;

const actionOf = (row: ReviewRow): SetAction => {
	switch (row.kind) {
		case 'gift':
			return row.given ? 'gift.given' : 'gift.idea';
		case 'todo':
			return 'todo.add';
		case 'note':
			return 'note.add';
		case 'plan':
			return 'plan.add';
		case 'date':
			return 'date.add';
		case 'birthday':
			return 'birthday.set';
		case 'school':
			return 'school.set';
	}
};

const riskOf = (row: ReviewRow): Risk =>
	row.kind === 'birthday' || row.kind === 'school' ? 'changes' : 'adds';

const field = (
	name: FieldName,
	after: string,
	edit: FieldEdit | null = { type: 'text' },
	before: string | null = null
): PreviewField => ({ name, before, after, edit });

interface DayOptions {
	years?: readonly string[];
	today?: string | null;
	yearless?: boolean;
}

function dayField(
	name: FieldName,
	day: string,
	{ years = [], today = null, yearless = false }: DayOptions = {},
	before: string | null = null
): PreviewField {
	return field(name, day, { type: 'day', day, years, today, yearless }, before);
}

function giverField(review: Review, row: ReviewRow): PreviewField | null {
	const { giver, giverKey } = row;
	if (giverKey === null) return null;
	// Ruled out, the field stays so that somebody can still be picked.
	if (!giver && !review.noGivers.includes(foldName(giverKey))) return null;
	const after = !giver ? '' : giver.status === 'known' ? giver.id : giver.said;
	return field('from', after, {
		type: 'person',
		choice: giver,
		key: giverKey,
		given: row.given,
		exclude: row.person.status === 'known' ? row.person.id : undefined
	});
}

function fieldsOf(review: Review, row: ReviewRow): PreviewField[] {
	switch (row.kind) {
		case 'gift': {
			const from = giverField(review, row);
			const gift = [field('title', row.text), ...(from ? [from] : [])];
			if (!row.given) return gift;
			const occasion: GiftOccasionPreset | '' = row.occasion ?? '';
			return [
				...gift,
				field('occasion', occasion, { type: 'choice' }),
				...(row.day
					? [
							dayField('date', row.day, {
								years: row.dated?.years ?? [],
								today: row.dated?.today ?? null
							})
						]
					: [])
			];
		}
		case 'note':
			return [field('fact', row.text)];
		case 'todo':
			return [field('task', row.text), ...(row.day ? [dayField('due', row.day)] : [])];
		case 'plan':
			return [
				field('title', row.text),
				...(row.day
					? [dayField('date', row.day)]
					: row.month
						? [field('date', row.month, null)]
						: [])
			];
		case 'date': {
			const kind = row.dateKind ?? 'custom';
			return [
				field('kind', kind, null),
				// Only a custom date files its own words.
				...(kind === 'custom' ? [field('label', row.text)] : []),
				...(row.day ? [dayField('date', row.day, { yearless: true })] : [])
			];
		}
		case 'birthday':
			return [
				row.day
					? dayField('date', row.day, { yearless: true }, row.previous)
					: field('date', row.birthYear ?? '', null, row.previous)
			];
		case 'school':
			return [field('school', row.text, { type: 'text' }, row.previous)];
	}
}

function blockedBy(row: ReviewRow): Blocked | null {
	if (row.person.status === 'open') return 'person';
	if (row.giver?.status === 'open') return 'giver';
	if (row.nothingNew) return 'onRecord';
	return row.kind !== 'birthday' && row.text.trim() === '' ? 'empty' : null;
}

function rowOf(review: Review, row: ReviewRow): PreviewRow {
	const action = actionOf(row);
	const risk = riskOf(row);
	return {
		key: row.key,
		action,
		person: { choice: row.person, key: row.personKey },
		fields: fieldsOf(review, row).map((one) =>
			one.name === COMPARED[action] && row.key in review.current
				? { ...one, before: review.current[row.key] ?? null }
				: one
		),
		effects:
			action === 'gift.given' && row.person.status === 'known'
				? [{ type: 'given', personId: row.person.id }]
				: [],
		risk,
		ticked: row.ticked,
		locked: false,
		blockedBy: blockedBy(row),
		changed: row.key in review.current,
		refused: review.refused[row.key] ?? null
	};
}

/** The names still to be settled among those the moment is about. */
const openNames = (review: Review): string[] => [
	...new Set(
		review.sorted.people
			.map((choice) => personOf(review, choice))
			.flatMap((choice) =>
				choice.status === 'open' && !review.noGivers.includes(foldName(choice.said))
					? [choice.said]
					: []
			)
	)
];

function momentRow(review: Review, changes: readonly PreviewRow[], at: PreviewContext): PreviewRow {
	const { anchorId, subjectIds } = momentPeople(review, at);
	const personIds = [
		...new Set([...(anchorId ? [anchorId] : []), ...at.referenced, ...subjectIds])
	];
	const stated = changes.filter((row) => row.blockedBy !== 'onRecord');
	const kept = stated.filter((row) => row.ticked);
	// With every row left out, what the text states still decides.
	const risks = (kept.length > 0 ? kept : stated).map((row) => row.risk);
	const byDefault = momentDefault(risks);
	const ticked = at.photos > 0 || (review.momentChoice ?? byDefault);
	const open = openNames(review);
	const effects: Effect[] =
		personIds.length === 0
			? [{ type: 'noPerson', open: open.length > 0 }]
			: ticked
				? [{ type: 'keptWith', personIds, open, also: changes.length > 0 }]
				: review.momentChoice === null
					? [{ type: risks.includes('changes') ? 'onlyChanges' : 'onlyRemovals' }]
					: [];
	return {
		key: MOMENT_KEY,
		action: 'moment',
		person: null,
		fields: [],
		effects,
		risk: 'adds',
		ticked,
		locked: at.photos > 0,
		blockedBy: personIds.length === 0 ? 'noPerson' : null
	};
}

export function previewOf(review: Review, at: PreviewContext): PreviewRow[] {
	const changes = rowsOf(review).map((row) => rowOf(review, row));
	return arranged(changes, momentRow(review, changes, at));
}
