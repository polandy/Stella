// What each of the reader's three densities means, so the canvas and the tests read the same numbers.

/** The densities the reader can choose between, tightest first. */
export const DENSITIES = ['compact', 'comfortable', 'spacious'] as const;
export type Density = (typeof DENSITIES)[number];

/** Where a map starts until the reader chooses: names side by side never touch. */
export const DEFAULT_DENSITY: Density = 'comfortable';

/** Narrower than this the map is a portrait column, so it starts spacious: names fill the height instead of piling up. */
export const NARROW_SCREEN_WIDTH = 640;

/** The density a map starts at for a screen `width` CSS pixels wide, until the reader chooses. */
export function startingDensity(width: number): Density {
	return width < NARROW_SCREEN_WIDTH ? 'spacious' : DEFAULT_DENSITY;
}

/** What a density sets on the canvas, in model units. */
export interface Spacing {
	/** The free arrangement's line length and an expand's spacing; always wider than a name. */
	edgeLength: number;
	/** How hard the free arrangement pushes people apart, which grows with the edge length. */
	repulsion: number;
}

const SPACINGS: Record<Density, Spacing> = {
	// Just past a name's width: the most people on one screen without names running together.
	compact: { edgeLength: 100, repulsion: 7000 },
	comfortable: { edgeLength: 116, repulsion: 10000 },
	spacious: { edgeLength: 150, repulsion: 18000 }
};

export function spacingFor(density: Density): Spacing {
	return SPACINGS[density];
}

/** A stored density read back; anything it does not know (or nothing) is the default. */
export function parseDensity(stored: string | null, fallback: Density = DEFAULT_DENSITY): Density {
	return DENSITIES.find((density) => density === stored) ?? fallback;
}
