import * as v from 'valibot';
import { INTL_LOCALES, type Locale } from '../i18n/locales';
import { createTranslator, type Translate } from '../i18n/translate';
import { relationshipRoleLabel, roleTermLabel } from '../relationships/roles';
import {
	CURRENT_RELATIONSHIP_STATUS,
	RELATIONSHIP_STATUSES,
	WIDOWED_READING
} from '../relationships/status';
import type { PersonChange, PersonField } from './person-change';
import type { Effect } from './preview-types';
import { LinkEndSchema } from './relations';
import type { ReviewRow } from './review';

// The words of a link in the reader's language, one line for each page (docs/dev/02 §2.28.12).

const LinkWords = v.array(
	v.object({
		...LinkEndSchema.entries,
		variant: v.picklist(['male', 'female', 'neutral']),
		reading: v.picklist([...RELATIONSHIP_STATUSES, WIDOWED_READING])
	})
);

/** What the other person is on this page, several links joined: *Neffe und Patenkind*. */
function linkWords(t: Translate, locale: Locale, value: string): string {
	const words = v.parse(LinkWords, JSON.parse(value)).map((link) => {
		const role = relationshipRoleLabel(t, link, link.variant, link.otherLabel);
		return link.reading === CURRENT_RELATIONSHIP_STATUS
			? role
			: `${role} (${t(`relationships.status.${link.reading}`)})`;
	});
	return new Intl.ListFormat(INTL_LOCALES[locale], { type: 'conjunction' }).format(words);
}

const isPageLine = ({ name }: PersonField) => name === 'atPerson' || name === 'atOther';

/** The fields with every link in words. */
export function saidIn(locale: Locale, fields: readonly PersonField[]): PersonField[] {
	const t = createTranslator(locale);
	const say = (value: string) => linkWords(t, locale, value);
	return fields.map((field) => {
		const { name, before, after, edit } = field;
		const ofLinks = Array.isArray(edit) && (name === 'atPerson' || name === 'which');
		const options = ofLinks
			? edit.map(({ value, label }) => ({
					value,
					label: label?.startsWith('[{') ? say(label) : label
				}))
			: edit;
		if (!isPageLine(field)) return { ...field, edit: options };
		const isWords = after.startsWith('[');
		return {
			...field,
			before: before && say(before),
			after: isWords ? say(after) : after,
			edit: options
		};
	});
}

/** That one link stands on both pages, and what Stella works out between the two by itself. */
export function linkEffects(
	{ otherEnd, timeLost }: ReviewRow,
	{ action, link, blocked, command }: PersonChange,
	locale: Locale
): Effect[] {
	const { choice } = otherEnd ?? {};
	if (!link || choice?.status !== 'known') return [];
	const { workedOut, doubtful } = link;
	const role =
		workedOut && roleTermLabel(createTranslator(locale), workedOut.term, workedOut.variant);
	return [
		...(command && action !== 'relationship.remove' ? [{ type: 'bothPages' as const }] : []),
		...(command && timeLost ? [{ type: 'timeLost' as const, words: timeLost }] : []),
		...(workedOut && role && blocked !== 'onRecord'
			? [
					{
						type: 'worksOut' as const,
						...{ personId: choice.id, role, via: workedOut.via, differs: doubtful }
					}
				]
			: [])
	];
}
