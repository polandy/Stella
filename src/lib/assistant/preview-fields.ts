import { foldName } from '../immich/match';
import type { GiftOccasionPreset } from '../gifts/gifts';
import { householdField, withFields } from './preview-person';
import type { FieldEdit, FieldName, PreviewField } from './preview-types';
import type { Review, ReviewRow } from './review';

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

/** What a row states, field by field. */
export function fieldsOf(review: Review, row: ReviewRow): PreviewField[] {
	switch (row.kind) {
		case 'gift': {
			const from = giverField(review, row);
			const givers = from ? [from, ...(row.withUs ? [householdField(row)] : [])] : [];
			const gift = [field('title', row.text), ...givers, ...withFields(row)];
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
