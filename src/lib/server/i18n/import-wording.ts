import { dayLabel } from '#lib/dates/labels.js';
import { INTL_LOCALES, LOCALES } from '#lib/i18n/locales.js';
import { createTranslator } from '#lib/i18n/translate.js';
import type { KnownLabel } from '#lib/import-match/card.js';
import type { ImportWording } from '#lib/server/domain/import/monica/plan.js';
import type { KnownLabelOf } from '#lib/server/domain/nextcloud/linked-person.js';

// The words the importer writes into the household's data (docs/dev/02 §2.16): content, so written once in the importing member's language.

/** The plan's wording, in the language of the request that started the import. */
export function importWording(locals: App.Locals): ImportWording {
	const t = createTranslator(locals.locale);
	const lang = { t, intlLocale: INTL_LOCALES[locals.locale] };
	return {
		gift: t('import.note.gift'),
		lifeEvent: t('import.note.lifeEvent'),
		pet: t('import.note.pet'),
		monicaActivity: (kind) => t('import.note.monicaActivity', { kind }),
		metThrough: (name) => t('import.metThrough', { name }),
		metThroughInfo: (info, name) => t('import.metThroughInfo', { info, name }),
		day: (isoDay) => dayLabel(lang, isoDay),
		fieldLabel: (label) => t(`import.review.label.${label}`)
	};
}

const KNOWN_LABELS: readonly KnownLabel[] = ['home', 'work', 'mobile'];

/** Each shared label's lower-case word in every language; built on first use, since the catalogues load after this module is imported. */
let knownWords: Map<string, KnownLabel> | null = null;
const wordsOfKnownLabels = () =>
	(knownWords ??= new Map(
		LOCALES.flatMap((locale) => {
			const t = createTranslator(locale);
			return KNOWN_LABELS.map((label) => [t(`import.review.label.${label}`).toLowerCase(), label]);
		})
	));

/** A typed label as the shared one in whichever language, written to the linked book the way every address book writes it (docs/dev/02 §2.16.3). */
export const knownLabel: KnownLabelOf = (text) =>
	wordsOfKnownLabels().get(text.trim().toLowerCase()) ?? null;

/** What a sync of the linked book writes, in the language of the member who started it. */
export const nextcloudWording = (locals: App.Locals) => ({ ...importWording(locals), knownLabel });
