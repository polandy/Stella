import { foldName } from '../immich/match';
import type { GiftOccasionPreset } from '../gifts/gifts';
import type { Action } from './reading';
import type { JsonCommand } from '../commands/commands';
import type { CommandFrame } from './proposals';
import type { Locale } from '../i18n/locales';
import { newPersonRow, personRowOf } from './preview-person';
import type {
	Blocked,
	Effect,
	FieldEdit,
	FieldName,
	PreviewField,
	PreviewRow,
	Risk
} from './preview-types';
import {
	commandsOf,
	momentPeople,
	newPeopleOf,
	personOf,
	rowsOf,
	type Review,
	type ReviewRow
} from './review';

// What each change shows before anything is written (docs/dev/02 §2.28.1): rows in their order, what each replaces and what blocks it.

export * from './preview-types';

export interface PreviewContext {
	/** Photos belong to the moment, so while any are attached it stays ticked. */
	photos: number;
	anchorId: string | null;
	referenced: readonly string[];
	subjectIds: readonly string[];
	allowed: (id: string) => boolean;
	/** The reader's, whose quote marks a nickname in a new name takes. */
	locale: Locale;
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
type ItemAction = keyof typeof COMPARED;

export const MOMENT_KEY = 'moment';

/** The most rows one save takes, the moment not counted; the server's limit (§2.28.5). */
export const MAX_SET_ITEMS = 30;

/** Unticked once every other row corrects or removes something. */
export const momentDefault = (risks: readonly Risk[]): boolean =>
	risks.length === 0 || risks.includes('adds');

/** The moment is the last of the rows that add or change; the removing ones follow it. */
export function arranged(changes: readonly PreviewRow[], moment: PreviewRow | null): PreviewRow[] {
	return [
		...changes.filter((row) => row.risk !== 'removes'),
		...(moment ? [moment] : []),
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
	/** What the other items call the person this one adds. */
	as?: string;
}

const comparedIn = (action: PreviewRow['action']): FieldName | undefined =>
	Object.entries(COMPARED).find(([one]) => one === action)?.[1];

const expected = ({ action, fields, expect }: PreviewRow): string | null =>
	expect !== undefined
		? expect
		: (fields.find((one) => one.name === comparedIn(action))?.before ?? null);

/** Each ticked row's command with what it expects to find. */
export function setItemsOf(
	review: Review,
	rows: readonly PreviewRow[],
	frame: Omit<CommandFrame, 'id'> & { newId: () => string }
): SetItem[] {
	return commandsOf(review, frame).map(({ key, command, as }) => {
		const row = rows.find((one) => one.key === key);
		if (!row) throw new Error(`No preview row for ${key}`);
		return { key, command, expect: expected(row), ...(as && { as }) };
	});
}

const WAITING: readonly (Blocked | null)[] = ['person', 'giver', 'other', 'choose'];
/** Whether a row waits for the member to say who or what is meant. */
export const isWaiting = (blocked: Blocked | null): boolean => WAITING.includes(blocked);

/** The ticked delete or merge, which the button names. */
export const aloneIn = (rows: readonly PreviewRow[]): PreviewRow | null =>
	rows.find((row) => row.alone && row.ticked && !row.blockedBy) ?? null;

/** The rows waiting for a member to say who is meant. */
export const openQuestionsOf = (rows: readonly PreviewRow[]): number =>
	rows.filter((row) => isWaiting(row.blockedBy)).length;

const actionOf = (row: ReviewRow): ItemAction => {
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
		default:
			throw new Error(`A ${row.kind} is no item`);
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
	return field(name, day, { type: 'day', day, years, today, yearless, optional: false }, before);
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
		default:
			return [];
	}
}

function blockedBy(row: ReviewRow): Blocked | null {
	if (row.person.status === 'open') return 'person';
	if (row.giver?.status === 'open') return 'giver';
	if (row.nothingNew) return 'onRecord';
	return row.kind !== 'birthday' && row.text.trim() === '' ? 'empty' : null;
}

/** A row also waits while a new person it names is left out. */
const needingNew = (row: PreviewRow, { lacksNew }: ReviewRow): PreviewRow =>
	lacksNew && !row.blockedBy ? { ...row, blockedBy: 'newPerson' } : row;

function rowOf(review: Review, row: ReviewRow, locale: Locale): PreviewRow {
	if (row.change) return needingNew(personRowOf(review, row, row.change, locale), row);
	const action = actionOf(row);
	const risk = riskOf(row);
	const shown: PreviewRow = {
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
	return needingNew(shown, row);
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

/** Why the moment has nobody: a new person it could be about is left out. */
const nobodyYet = (review: Review): Blocked =>
	newPeopleOf(review).some((one) => one.choice.status === 'known' && !one.savable)
		? 'newPerson'
		: 'noPerson';

function momentRow(review: Review, changes: readonly PreviewRow[], at: PreviewContext): PreviewRow {
	const { anchorId, subjectIds } = momentPeople(review, at);
	const personIds = [
		...new Set([...(anchorId ? [anchorId] : []), ...at.referenced, ...subjectIds])
	];
	const stated = changes.filter((row) => row.blockedBy !== 'onRecord' && row.blockedBy !== 'gone');
	const kept = stated.filter((row) => row.ticked);
	// With every row left out, what the text states still decides.
	const risks = (kept.length > 0 ? kept : stated).map((row) => row.risk);
	const byDefault = momentDefault(risks);
	const ticked = at.photos > 0 || (review.momentChoice ?? byDefault);
	const open = openNames(review);
	const nobody = personIds.length === 0 ? nobodyYet(review) : null;
	const effects: Effect[] = nobody
		? nobody === 'noPerson'
			? [{ type: 'noPerson', open: open.length > 0 }]
			: []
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
		blockedBy: nobody
	};
}

export function previewOf(review: Review, at: PreviewContext): PreviewRow[] {
	const changes = rowsOf(review).map((row) => rowOf(review, row, at.locale));
	const added = newPeopleOf(review).map((person) => newPersonRow(review, person));
	const all = [...added, ...changes];
	if (!all.some((row) => row.alone)) return arranged(all, momentRow(review, changes, at));
	// A delete or a merge stands alone; photos are a moment's, so while any are attached that one is kept instead.
	if (at.photos === 0) return arranged(all, null);
	const held = all.map((row): PreviewRow =>
		row.alone && !row.blockedBy ? { ...row, blockedBy: 'photos' } : row
	);
	return arranged(held, momentRow(review, held, at));
}

/** A kept record as the undone list reads it: whose, then what. */
export const keptLabel = ({ name, title }: { name: string | null; title: string }) =>
	name && name !== title ? `${name}: ${title}` : title;
