// The token table (docs/dev/05 §5.2.2): `--ctp-*` never leave `app.css`, so swapping a flavour stays a one-file change.

import type { RelationshipCategory } from '../relationships/categories';

/** Every accent the palette publishes, in the order the colour pickers offer them. */
export const ACCENTS = [
	'rosewater',
	'flamingo',
	'pink',
	'mauve',
	'red',
	'maroon',
	'peach',
	'yellow',
	'green',
	'teal',
	'sky',
	'sapphire',
	'blue',
	'lavender'
] as const;

/** One of `ACCENTS`. Tag and circle colours are stored as these names. */
export type Accent = (typeof ACCENTS)[number];

/** Red is left out: it is the danger signal, and a person is never a warning. */
export const AVATAR_ACCENTS = ACCENTS.filter((accent) => accent !== 'red');

/** Per flavour, never per component, published in `app.css` as `--tint-*`; Mocha mixes more, 28 % being the ceiling before its accents drop below 4.5:1. */
export const TINT_PERCENT = {
	light: { avatar: 22, chip: 16, chipActive: 28 },
	dark: { avatar: 28, chip: 22, chipActive: 28 }
} as const;

/** Mocha only: gives the disc its identity without darkening the ground the initials are read on. */
export const AVATAR_RING_PX = { light: 0, dark: 1.5 } as const;

/** The CSS variable that carries an accent. */
export function accentVar(accent: Accent): string {
	return `var(--accent-${accent})`;
}

/** The CSS variable that carries a relationship category's fixed accent. */
export function categoryVar(category: RelationshipCategory): string {
	return `var(--cat-${category})`;
}

/** Labelled in `--fg`, not the accent, which falls below AA on its own tint in Latte (docs/dev/05 §5.6). */
export function accentChipStyle(accent: Accent, options?: { active?: boolean }): string {
	// Over --card: Latte's active red is 4.11:1 over the page ground, 4.87:1 over the card.
	const tint = options?.active
		? 'var(--tint-chip-active), var(--card)'
		: 'var(--tint-chip), transparent';
	return `background:color-mix(in srgb, ${accentVar(accent)} ${tint});color:var(--fg)`;
}

/** Initials in `--fg` like a chip's label; mixed over `--card` so it stays opaque in a stack; the ring is zero unless the theme sets `--avatar-ring`. */
export function accentAvatarStyle(accent: Accent): string {
	return (
		`background:color-mix(in srgb, ${accentVar(accent)} var(--tint-avatar), var(--card));` +
		`box-shadow:inset 0 0 0 var(--avatar-ring) ${accentVar(accent)};color:var(--fg)`
	);
}

/** The avatar's tint, so a face keeps its colour across list and map; white on the flat accent fell to 1.5:1 in Mocha (docs/dev/05 §5.9). */
export function accentDiscFill(accent: Accent): string {
	return `color-mix(in srgb, ${accentVar(accent)} var(--tint-avatar), var(--card))`;
}

/** Inline style for a solid colour dot, as used by circles and legends. */
export function accentDotStyle(accent: Accent): string {
	return `background:${accentVar(accent)}`;
}

/** The one open/close motion (docs/dev/05 §5.11); `app.css` publishes the same values and `motion.test.ts` holds them together. */
export const MOTION = {
	expandMs: 300,
	fadeMs: 200,
	easing: 'cubic-bezier(0.2, 0, 0, 1)'
} as const;
