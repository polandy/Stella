import type { Locale } from '../i18n/locales';
import { createTranslator } from '../i18n/translate';
import { isContactAction } from './contact-change';
import { countsText } from './counts-text';
import { revealOf } from './person-record-change';
import { shownAfter, type PersonChange, type PersonField } from './person-change';
import { NOBODY } from './person-facts';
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
		edit === null ? null : edit === 'text' ? { type: 'text' } : { type: 'choice', options: edit };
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
const ADDITIONS = ['relationship.set', 'circle.join', 'tag.add'] as const;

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

/** The changes whose words may add the gift idea or the to-do when no record fits them. */
const INSTEAD = ['gift.markBought', 'todo.tick'] as const;

export function personRowOf(
	review: Review,
	row: ReviewRow,
	change: PersonChange,
	locale: Locale
): PreviewRow {
	const { action, expect } = change;
	const known = row.person.status === 'known' ? row.person.id : null;
	const t = createTranslator(locale);
	const fields = saidIn(locale, change.fields).map((one) =>
		one.name === 'lost' || one.name === 'joined'
			? { ...one, after: countsText(t, locale, one.name, one.after) }
			: one
	);
	const { merge } = change;
	const adds = isAdding(action) && fields.every((one) => one.before === null);
	return {
		key: row.key,
		action,
		person: { choice: row.person, key: row.personKey },
		fields: [
			...otherField(row, change.blocked),
			...fields.map((one) => personField(row, one)),
			...(known ? shownAsField(review, known, change, locale) : [])
		],
		effects: known ? [...personEffects(change, known), ...linkEffects(row, change, locale)] : [],
		risk: removes(row) || action === 'relationship.remove' ? 'removes' : adds ? 'adds' : 'changes',
		ticked: row.ticked,
		locked: false,
		blockedBy: known ? change.blocked : 'person',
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
