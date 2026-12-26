import type { Locale } from '../i18n/locales';
import type { Translate } from '../i18n/translate';
import { NO_RECORDS, readCounts, type RecordCountKind } from '../commands/record-counts';

/** The kinds in words, a moment about others too among the moments. */
const NAMED = [
	'moment',
	'note',
	'interaction',
	'photo',
	'date',
	'field',
	'relationship',
	'circle',
	'tag',
	'gift',
	'giftIdea',
	'todo',
	'plan'
] as const satisfies readonly RecordCountKind[];

/** *2 notes, 1 relationship, 1 gift idea* (docs/dev/02 §2.28.14); `lost` leaves out the moments that outlive the person. */
export function countsText(
	t: Translate,
	locale: Locale,
	how: 'lost' | 'joined',
	value: string
): string {
	const counts = readCounts(value) ?? NO_RECORDS;
	const named = NAMED.flatMap((kind) => {
		const more = kind === 'moment' && how === 'joined' ? counts.sharedMoment : 0;
		const count = counts[kind] + more;
		return count > 0 ? [t(`assistant.count.${kind}`, { count })] : [];
	});
	return named.length > 0
		? new Intl.ListFormat(locale, { type: 'unit' }).format(named)
		: t('assistant.count.none');
}
