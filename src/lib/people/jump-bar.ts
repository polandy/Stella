import type { ContactSection } from './sections';

// The jump bar (docs/dev/05 §5.5): one link per card, never *Mentioned in*; every linked card stands even when empty, as its add button is there.

/** The cards the bar links, in the page's order. */
export const JUMP_SECTIONS = [
	'relationships',
	'photos',
	'story',
	'notes',
	'gifts'
] as const satisfies readonly ContactSection[];
export type JumpSection = (typeof JUMP_SECTIONS)[number];

/** The counts in the cards' headers; the story is paged and has none. */
export interface JumpCounts {
	relationships: number;
	photos: number;
	notes: number;
}

/** Whether a card's header carries a count, so its link can carry one too. */
function isCounted(section: JumpSection): section is keyof JumpCounts {
	return section !== 'story' && section !== 'gifts';
}

/** One link of the bar: the card, and its count where it has one worth saying. */
export interface JumpEntry {
	section: JumpSection;
	count: number | null;
}

/** What the bar shows. A count of nothing is left off: "Photos 0" only takes room. */
export function jumpEntries(counts: JumpCounts): JumpEntry[] {
	return JUMP_SECTIONS.map((section) => {
		const count = isCounted(section) ? counts[section] : null;
		return { section, count: count ? count : null };
	});
}

/** Where a card's top stands, in pixels from the top of the visible page. */
export interface CardTop {
	section: JumpSection;
	top: number;
}

/** The visible page, as far as the decision needs it. */
export interface JumpView {
	/** How far below the visible top a card counts as being read: the bar's foot, about. */
	line: number;
	/** The visible page's height. */
	height: number;
	/** Whether the page is scrolled as far down as it goes. */
	atBottom: boolean;
}

/** The card whose top passed under the bar last, the first of side-by-side cards; none above the first card; at the foot, the last card showing. */
export function currentSection(cards: readonly CardTop[], view: JumpView): JumpSection | null {
	if (view.atBottom) {
		const onScreen = cards.filter((card) => card.top < view.height);
		if (onScreen.length > 0) return onScreen[onScreen.length - 1].section;
	}
	let current: CardTop | null = null;
	for (const card of cards) {
		if (card.top > view.line) continue;
		if (current === null || card.top > current.top) current = card;
	}
	return current?.section ?? null;
}

/** A tapped link stays marked through the glide and after, until the reader scrolls on their own. */
export function markedSection(
	measured: JumpSection | null,
	tapped: JumpSection | null
): JumpSection | null {
	return tapped ?? measured;
}

/** Where the bar stands against the identity card, as far as showing it needs. */
export interface BarPlace {
	/** The identity card's bottom, in pixels from the top of the visible page. */
	cardBottom: number;
	/** The bar's own height. */
	barHeight: number;
}

/** Shown only once it sticks, so a tapped bar never vanishes under the finger (docs/dev/05 §5.5). */
export function barVisible(place: BarPlace): boolean {
	return place.cardBottom <= place.barHeight;
}

/** Whether `key` (a `KeyboardEvent.key`) scrolls the page — the reader moving on by keyboard. */
export function scrollsThePage(key: string): boolean {
	return SCROLL_KEYS.has(key);
}

const SCROLL_KEYS = new Set(['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End', ' ']);
