/** About how many characters fit on one line of a name, drawn at `NODE_LABEL_WIDTH`. */
export const NAME_LINE_CHARACTERS = 16;

/** A name on at most two lines, broken at the space nearest its middle; what still does not fit is cut with an ellipsis. */
export function nameInTwoLines(
	name: string,
	lineCharacters: number = NAME_LINE_CHARACTERS
): string {
	const words = name.trim().split(/\s+/).filter(Boolean);
	const whole = words.join(' ');
	if (whole.length <= lineCharacters) return whole;

	// Every break between two words; the most even one wins, ties going to the longer first line.
	let best: { first: string; second: string } | null = null;
	let bestGap = Infinity;
	for (let i = 1; i < words.length; i++) {
		const first = words.slice(0, i).join(' ');
		const second = words.slice(i).join(' ');
		const gap = Math.abs(first.length - second.length);
		if (gap < bestGap || (gap === bestGap && best && first.length > best.first.length)) {
			best = { first, second };
			bestGap = gap;
		}
	}
	const [first, second] = best ? [best.first, best.second] : [whole, ''];
	const cut = (line: string) =>
		line.length <= lineCharacters ? line : `${line.slice(0, lineCharacters - 1)}…`;
	return second ? `${cut(first)}\n${cut(second)}` : cut(first);
}
