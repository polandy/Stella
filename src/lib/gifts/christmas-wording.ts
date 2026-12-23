import type { Translate } from '#lib/i18n/translate.js';
import type { OccasionSummary } from './occasion-summary';

/** The second line and the chip of Home's Christmas row; an open chip still asks for something. */
export function christmasWording(
	t: Translate,
	{ people, ready, toBuy, nothing, firstWithNothing }: OccasionSummary
): { line: string; chip: { text: string; open: boolean } | null } {
	if (people === 0) return { line: t('home.occasion.noIdeas'), chip: null };
	const counts = { ready, people };
	const line =
		nothing > 1
			? t('home.occasion.readyManyNothing', { ...counts, count: nothing })
			: firstWithNothing !== null
				? t('home.occasion.readyOneNothing', { ...counts, name: firstWithNothing })
				: toBuy > 0
					? t('home.occasion.readyToBuy', { ...counts, count: toBuy })
					: t('home.occasion.ready', counts);
	const chip =
		nothing > 0
			? { text: t('home.occasion.chipMissing', { count: nothing }), open: true }
			: toBuy > 0
				? { text: t('home.occasion.chipToBuy', { count: toBuy }), open: true }
				: { text: t('home.occasion.chipReady'), open: false };
	return { line, chip };
}
