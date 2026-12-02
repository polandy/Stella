// Pure and client-safe, so the outbox's command schema checks the same list the domain stores (docs/dev/02 §2.8).

export const TAG_COLORS = [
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

export type TagColor = (typeof TAG_COLORS)[number];
