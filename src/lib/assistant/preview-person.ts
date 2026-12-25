import type { Locale } from '../i18n/locales';
import { isContactAction, isRemoval } from './contact-change';
import { shownAfter, type PersonChange, type PersonField } from './person-change';
import { NOBODY } from './person-facts';
import type { Effect, FieldEdit, PreviewField, PreviewRow } from './preview-types';
import { fieldKey, type Review, type ReviewRow } from './review';

// The row of a change to the person (docs/dev/02 §2.28.11).

/** A field of a change to the person, its answers kept by name. */
function personField(row: ReviewRow, { name, before, after, edit }: PersonField): PreviewField {
	if (edit === 'day') {
		const day = { type: 'day', day: after, years: [], today: null, yearless: false } as const;
		return { name, before, after, edit: { ...day, optional: true } };
	}
	const how: FieldEdit | null =
		edit === null ? null : edit === 'text' ? { type: 'text' } : { type: 'choice', options: edit };
	return { name, before, after, edit: how, key: fieldKey(row.key, name) };
}

function personEffects(change: PersonChange, personId: string): Effect[] {
	const { action, fields, livesWith, widows } = change;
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

export function personRowOf(
	review: Review,
	row: ReviewRow,
	change: PersonChange,
	locale: Locale
): PreviewRow {
	const { action, fields, expect } = change;
	const known = row.person.status === 'known' ? row.person.id : null;
	const adds = isContactAction(action) && fields.every((one) => one.before === null);
	return {
		key: row.key,
		action,
		person: { choice: row.person, key: row.personKey },
		fields: [
			...fields.map((one) => personField(row, one)),
			...(known ? shownAsField(review, known, change, locale) : [])
		],
		effects: known ? personEffects(change, known) : [],
		risk: isRemoval(action) ? 'removes' : adds ? 'adds' : 'changes',
		ticked: row.ticked,
		locked: false,
		blockedBy: known ? change.blocked : 'person',
		expect,
		changed: row.key in review.current,
		refused: review.refused[row.key] ?? null
	};
}
