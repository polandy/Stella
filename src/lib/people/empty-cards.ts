import type { ContactSection } from './sections';

// Most people are reference records, so empty cards shrink (docs/dev/05 §5.5); the jump bar may only link a card that is there.

/** `card` full, `line` one line until its form opens, `absent` not on the page. */
export type CardShape = 'card' | 'line' | 'absent';

/** People and the story keep their cards, as adding starts there; *Mentioned in* is passive. */
const SHAPE_WHEN_EMPTY = {
	relationships: 'card',
	photos: 'line',
	story: 'card',
	notes: 'line',
	gifts: 'line',
	plans: 'line',
	todos: 'line',
	mentions: 'absent'
} as const satisfies Record<ContactSection, CardShape>;

/** How `section` stands, given whether it holds anything to show. */
export function cardShape(section: ContactSection, holdsSomething: boolean): CardShape {
	return holdsSomething ? 'card' : SHAPE_WHEN_EMPTY[section];
}
