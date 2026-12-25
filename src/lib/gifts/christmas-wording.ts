import type { Translate } from '#lib/i18n/translate.js';

/** Counts of Christmas's list: everybody on it, split by how far their gift is. */
export interface ChristmasCounts {
	people: number;
	ready: number;
	toBuy: number;
	nothing: number;
}

/** The second line and the chip of Home's Christmas row; an open chip still asks for something. */
export function christmasWording(
	t: Translate,
	{ people, ready, toBuy, nothing }: ChristmasCounts
): { line: string; chip: { text: string; open: boolean } | null } {
	if (people === 0) return { line: t('home.occasion.noIdeas'), chip: null };
	const counts = { ready, people };
	const open = toBuy + nothing;
	if (open === 0) {
		const chip = { text: t('home.occasion.chipReady'), open: false };
		return { line: t('home.occasion.ready', counts), chip };
	}
	return {
		line: t('home.occasion.readyToBuy', { ...counts, count: open }),
		chip: { text: t('home.occasion.chipToBuy', { count: open }), open: true }
	};
}
