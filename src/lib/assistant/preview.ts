import { foldName } from '../immich/match';
import type { Action } from './reading';
import type { JsonCommand } from '../commands/commands';
import { giftEffects } from './gift-surprise';
import type { CommandFrame } from './proposals';
import type { Locale } from '../i18n/locales';
import { fieldsOf } from './preview-fields';
import { newPersonRow, onlyRecords, personRowOf } from './preview-person';
import type { Blocked, Effect, FieldName, PreviewRow, Risk } from './preview-types';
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
	/** The composer's, which the rows are filed with. */
	visibility: CommandFrame['visibility'];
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

/** The text stated nothing but the moment, and it has nobody: Save can ask instead of being off. */
export const wantsOnlyAPerson = (rows: readonly PreviewRow[]): boolean =>
	rows.length === 1 && rows[0]?.action === 'moment' && rows[0].blockedBy === 'noPerson';

/** Rows filed although the moment is not: left out, or nobody it may name. Photos are the moment's, so they keep it. */
export const savesRowsAlone = (rows: readonly PreviewRow[], photos: number): boolean =>
	photos === 0 &&
	countOf(rows) > 0 &&
	!rows.some((row) => row.action === 'moment' && row.ticked && !row.blockedBy);

/** The ticked rows that go into the change set. */
export const setCountOf = (rows: readonly PreviewRow[]): number =>
	rows
		.filter((row) => row.action !== 'moment' && row.ticked && !row.blockedBy)
		.reduce((sum, row) => sum + (row.size ?? 1), 0);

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

/** The ticked delete or merge, which the button names. */
export const aloneIn = (rows: readonly PreviewRow[]): PreviewRow | null =>
	rows.find((row) => row.alone && row.ticked && !row.blockedBy) ?? null;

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

function blockedBy(row: ReviewRow): Blocked | null {
	if (row.person.status === 'open') return 'person';
	if (row.giver?.status === 'open') return 'giver';
	if (row.alongside.some(({ choice }) => choice.status === 'open')) return 'giver';
	if (row.nothingNew) return 'onRecord';
	return row.kind !== 'birthday' && row.text.trim() === '' ? 'empty' : null;
}

/** A row also waits while a new person it names is left out. */
const needingNew = (row: PreviewRow, { lacksNew }: ReviewRow): PreviewRow =>
	lacksNew && !row.blockedBy ? { ...row, blockedBy: 'newPerson' } : row;

function rowOf(review: Review, row: ReviewRow, at: PreviewContext): PreviewRow {
	if (row.change) return needingNew(personRowOf(review, row, row.change, at.locale), row);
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
		effects: giftEffects(row, { visibility: at.visibility, keepFrom: review.sorted.keepFrom }),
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
	const deciding = kept.length > 0 ? kept : stated;
	const risks = deciding.map((row) => row.risk);
	const recorded = onlyRecords(deciding.map((row) => row.action));
	const why = recorded ? 'onlyRecords' : risks.includes('changes') ? 'onlyChanges' : 'onlyRemovals';
	const byDefault = !recorded && momentDefault(risks);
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
				? [{ type: why }]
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
	const changes = rowsOf(review).map((row) => rowOf(review, row, at));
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
