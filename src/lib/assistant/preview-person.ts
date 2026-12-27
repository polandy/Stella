import { GIVER_US } from './records';
import type { Locale } from '../i18n/locales';
import { createTranslator } from '../i18n/translate';
import { GENDERS } from '../people/gender';
import { isContactAction } from './contact-change';
import { countsText } from './counts-text';
import { revealOf } from './person-record-change';
import { shownAfter, type PersonChange, type PersonField } from './person-change';
import { NOBODY } from './person-facts';
import type { PersonChoice } from './people';
import { NOBODY_ID } from './settle';
import type { Effect, FieldEdit, PreviewField, PreviewRow } from './preview-types';
import { linkEffects, saidIn } from './preview-link';
import { isPersonRecord, removes, standsAlone } from './proposals';
import { fieldKey, type NewPerson, type Review, type ReviewRow } from './review';

// The row of a change to the person (docs/dev/02 §2.28.11).

/** A field of a change to the person, its answers kept by name. */
function personField(row: ReviewRow, field: PersonField): PreviewField {
	const { name, before, after, edit, page, about, records } = field;
	const pages = { ...(page && { page }), ...(about && { about }), ...(records && { records }) };
	if (edit === 'day' && field.name === 'date' && row.dated) {
		// A gift given keeps the years its words leave open.
		const { years, today } = row.dated;
		const day = {
			type: 'day',
			day: after,
			years,
			today,
			yearless: false,
			optional: false
		} as const;
		return { name, before, after, edit: day };
	}
	if (edit === 'day') {
		const day = { type: 'day', day: after, years: [], today: null, yearless: false } as const;
		return { name, before, after, edit: { ...day, optional: true } };
	}
	// A gift given takes its occasion from the presets.
	if (name === 'occasion') return { name, before, after, edit: { type: 'choice' } };
	const how: FieldEdit | null =
		edit === null
			? null
			: edit === 'text'
				? { type: 'text' }
				: edit === 'lines'
					? { type: 'text', lines: true }
					: edit === 'optionalText'
						? { type: 'text', optional: true }
						: { type: 'choice', options: edit };
	return { name, before, after, edit: how, key: fieldKey(row.key, name), ...pages };
}

function personEffects(change: PersonChange, personId: string): Effect[] {
	const { action, fields, livesWith, widows, fromIdea, merge } = change;
	const former = fields.find((one) => one.name === 'formerName')?.after.trim();
	const scope = fields.find((one) => one.name === 'scope')?.after === 'everyone';
	return [
		...(former ? [{ type: 'stillFound' as const, personId, name: former }] : []),
		...(livesWith.length > 0
			? [
					{
						type: 'livesWith' as const,
						scope: scope ? ('everyone' as const) : ('only' as const),
						names: livesWith
					}
				]
			: []),
		...(action === 'person.died' ? [{ type: 'died' as const }] : []),
		...(action === 'person.archive' ? [{ type: 'archives' as const }] : []),
		...(action === 'person.delete' && change.blocked === null
			? [{ type: 'noWayBack' as const, action: 'delete' as const, personId }]
			: []),
		...(merge
			? [{ type: 'noWayBack' as const, action: 'merge' as const, personId: merge.mergedId }]
			: []),
		...(fromIdea ? [{ type: 'fromIdea' as const, on: fromIdea }] : []),
		...(widows ? [{ type: 'widows' as const, ...widows }] : [])
	];
}

/** *Shown as*, once the new parts change it. */
function shownAsField(
	review: Review,
	personId: string,
	change: PersonChange,
	locale: Locale
): PreviewField[] {
	const person = review.sorted.records?.[personId] ?? NOBODY;
	if (change.action !== 'name.set' || change.blocked === 'noName') return [];
	const shown = shownAfter(person, change.fields, locale);
	const { displayName: before } = person;
	return shown === before ? [] : [{ name: 'shownAs', before, after: shown, edit: null }];
}

/** Actions that put something new on record unless they replace a value. */
const isAdding = (action: PersonChange['action']) =>
	isContactAction(action) || ADDITIONS.some((one) => one === action);
const ADDITIONS = [
	'relationship.set',
	'circle.join',
	'circle.create',
	'tag.add',
	'interaction.log',
	'giftGroup.add',
	'stock.add',
	'stock.assign'
] as const;

/** Who is at the other end, shown only where the member has to say or may say otherwise. */
function otherField(
	{ kind, otherEnd, person }: ReviewRow,
	blocked: PersonChange['blocked']
): PreviewField[] {
	if (!otherEnd) return [];
	const { choice, key } = otherEnd;
	const isSure = choice.status === 'known' && !choice.said && !choice.candidateIds?.length;
	const isSame = choice.status === 'known' && person.status === 'known' && choice.id === person.id;
	if (isSure && !isSame && blocked !== 'noLink') return [];
	const exclude = person.status === 'known' ? person.id : undefined;
	const recordedOnly = isPersonRecord(kind);
	const edit = { type: 'person', choice, key, given: false, exclude, recordedOnly } as const;
	return [
		{ name: 'with', before: null, after: choice.status === 'known' ? choice.id : choice.said, edit }
	];
}

const pick = (
	row: ReviewRow,
	name: 'from' | 'with',
	choice: PersonChoice | null,
	key: string
): PreviewField => ({
	name,
	before: null,
	after: !choice ? '' : choice.status === 'known' ? choice.id : choice.said,
	edit: {
		type: 'person',
		choice,
		key,
		given: false,
		exclude: row.person.status === 'known' ? row.person.id : undefined
	},
	key: `${row.key}.${name}.${key}`
});

/** Those beside the giver of a gift, or in a group. */
export const withFields = (row: ReviewRow): PreviewField[] =>
	row.alongside.map(({ choice, key }) => pick(row, 'with', choice, key));

/** Unticked too once every other row is its own record: a log entry, or a present about nobody. */
const RECORDS_THEMSELVES: readonly PreviewRow['action'][] = ['interaction.log', 'stock.add'];
export const onlyRecords = (actions: readonly PreviewRow['action'][]): boolean =>
	actions.length > 0 && actions.every((action) => RECORDS_THEMSELVES.includes(action));

/** Who gives an assigned gift, and those beside the giver or in the group, each settled where they stand. */
function besideFields(row: ReviewRow, change: PersonChange): PreviewField[] {
	const assigns = change.action === 'gift.assign' && change.blocked !== 'noRecord';
	return [...(assigns ? fromFields(row, change.givenBy ?? null) : []), ...withFields(row)];
}

/** The household as a giver: told, not picked. */
export const householdField = (row: ReviewRow, before: string | null = null): PreviewField => ({
	name: 'from',
	before,
	after: GIVER_US,
	edit: null,
	key: `${row.key}.from.${GIVER_US}`
});

/** *From*, with who gives so far as what is replaced. */
function fromFields(row: ReviewRow, before: string | null): PreviewField[] {
	if (row.giverKey === null) return row.withUs ? [householdField(row, before)] : [];
	const named = { ...pick(row, 'from', row.giver, row.giverKey), before };
	return row.withUs && row.giver ? [named, householdField(row)] : [named];
}

/** The changes whose words may add the gift idea or the to-do when no record fits them. */
const INSTEAD = ['gift.markBought', 'gift.assign', 'todo.tick'] as const;

const isOpen = (choice: PersonChoice | null) => choice?.status === 'open';

/** A giver or a further recipient nobody picked yet keeps the row waiting. */
function blockedOf(
	row: ReviewRow,
	change: PersonChange,
	settled: boolean
): PreviewRow['blockedBy'] {
	if (!settled) return 'person';
	if (change.blocked) return change.blocked;
	if (row.alongside.some(({ choice }) => isOpen(choice)) || isOpen(row.giver)) return 'giver';
	return null;
}

export function personRowOf(
	review: Review,
	row: ReviewRow,
	change: PersonChange,
	locale: Locale
): PreviewRow {
	const { action, expect } = change;
	const isNobody = row.person.status === 'known' && row.person.id === NOBODY_ID;
	const known = row.person.status === 'known' && !isNobody ? row.person.id : null;
	const t = createTranslator(locale);
	const fields = saidIn(locale, change.fields).map((one) =>
		one.name === 'lost' || one.name === 'joined'
			? { ...one, after: countsText(t, locale, one.name, one.after) }
			: one.name === 'gender'
				? { ...one, edit: GENDERS.map((value) => ({ value, label: t(`contact.gender.${value}`) })) }
				: one
	);
	const { merge } = change;
	const adds = isAdding(action) && fields.every((one) => one.before === null);
	return {
		key: row.key,
		action,
		person: isNobody ? null : { choice: row.person, key: row.personKey },
		fields: [
			...otherField(row, change.blocked),
			...fields.map((one) => personField(row, one)),
			...besideFields(row, change),
			...(known ? shownAsField(review, known, change, locale) : [])
		],
		effects: known ? [...personEffects(change, known), ...linkEffects(row, change, locale)] : [],
		risk: removes(row) || action === 'relationship.remove' ? 'removes' : adds ? 'adds' : 'changes',
		ticked: row.ticked,
		locked: false,
		blockedBy: blockedOf(row, change, known !== null || isNobody),
		...(change.then && { size: 2 }),
		expect,
		changed: row.key in review.current,
		refused: review.refused[row.key] ?? null,
		refusal: (change.link ?? merge)?.refusal?.(t) ?? null,
		instead:
			action === 'person.delete'
				? known !== null
				: change.blocked === 'noRecord' && INSTEAD.some((one) => one === action),
		recordedOnly: isPersonRecord(row.kind),
		alone: standsAlone(row),
		...(change.page && { page: change.page }),
		...(merge && {
			merge: {
				keepId: merge.keepId,
				mergedId: merge.mergedId,
				reveal: merge.reveals ? revealOf(merge.keepId, merge.mergedId) : null,
				confirmed: merge.confirmed
			}
		})
	};
}

/** The row that adds somebody new (§2.28.3). */
export function newPersonRow(review: Review, person: NewPerson): PreviewRow {
	const { key, choice, ticked } = person;
	const nameField = (name: 'firstName' | 'lastName'): PreviewField => ({
		name,
		before: null,
		after: person[name],
		edit: { type: 'text' },
		key: fieldKey(key, name)
	});
	const unknown = choice.status === 'known' && !choice.candidateIds?.length && !review.found[key];
	const noLastName = person.lastName.trim() === '' ? 'noLastName' : null;
	return {
		key,
		action: 'contact.add',
		person: { choice, key: person.personKey },
		fields: [nameField('firstName'), nameField('lastName')],
		effects: unknown ? [{ type: 'unknownName' }] : [],
		risk: 'adds',
		ticked,
		locked: false,
		blockedBy: choice.status === 'open' ? 'person' : noLastName,
		expect: review.current[key] ?? null,
		changed: key in review.current,
		refused: review.refused[key] ?? null
	};
}
