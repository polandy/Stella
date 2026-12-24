// When a phone shows the family tree instead of the explorer, and the small shapes that tree is drawn with.

/** The most 14 px characters one tree slot holds before the role is squeezed to fit. */
export const ROLE_CHARS = 11;

/** How far above a child's centre the line from its parent turns: clear of the disc and of the texts above. */
const ELBOW_ABOVE_CHILD = 26;
/** From a disc's centre to just under its name, and what each role line adds to that. */
const UNDER_NAME = 48;
export const ROLE_LINE_HEIGHT = 15;

export function showsTree(input: {
	phone: boolean;
	full: boolean;
	pathTo: string | null;
	centreIsPerson: boolean;
}): boolean {
	return input.phone && !input.full && input.pathTo === null && input.centreIsPerson;
}

/** A role on at most two lines: a former mark goes under it, a long hyphenated word breaks. */
export function roleLines(words: string): string[] {
	if (words === '') return [];
	const marked = words.split(/ (?=·)/);
	if (marked.length > 1) return [marked[0], marked.slice(1).join(' ')];
	const hyphen = words.indexOf('-') + 1;
	if (words.length <= ROLE_CHARS || hyphen === 0) return [words];
	return [words.slice(0, hyphen), words.slice(hyphen)];
}

/** A parent's line to a child, at right angles, starting under the parent's texts so it crosses neither. */
export function elbowPath(
	from: { x: number; y: number },
	to: { x: number; y: number },
	roleLineCount: number
): string {
	const start = from.y + UNDER_NAME + roleLineCount * ROLE_LINE_HEIGHT;
	return `M${from.x} ${start}V${to.y - ELBOW_ABOVE_CHILD}H${to.x}V${to.y}`;
}

/** Solid for a parent, dashed for partners, faded once the tie has ended. */
export function linkStyle(link: { kind: 'parent' | 'partner'; former: boolean }) {
	const parent = link.kind === 'parent';
	return {
		stroke: parent ? 'var(--cat-family)' : 'var(--cat-romantic)',
		dash: parent ? undefined : '6 4',
		opacity: link.former ? 0.5 : 1
	};
}
