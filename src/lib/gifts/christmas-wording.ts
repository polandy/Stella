import type { Translate } from '#lib/i18n/translate.js';
import type { OccasionSummary } from './occasion-summary';

/** The second line and the chip of Home's Christmas row; an open chip still asks for something. */
export function christmasWording(
	t: Translate,
	{ people, ready, toBuy }: OccasionSummary
): { line: string; chip: { text: string; open: boolean } | null } {
	if (people === 0) return { line: t('home.occasion.noIdeas'), chip: null };
	const counts = { ready, people };
	if (toBuy === 0) {
		const chip = { text: t('home.occasion.chipReady'), open: false };
		return { line: t('home.occasion.ready', counts), chip };
	}
	return {
		line: t('home.occasion.readyToBuy', { ...counts, count: toBuy }),
		chip: { text: t('home.occasion.chipToBuy', { count: toBuy }), open: true }
	};
}
