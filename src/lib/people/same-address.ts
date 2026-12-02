// Equal after folding case, spaces and punctuation, nothing looser, as a near-match would move someone unasked.

/** The words of an address, lower-cased, in order, one space between them. */
export function foldAddress(line: string): string {
	return line
		.toLocaleLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();
}

/** Whether two lines name the same address; two blank lines name none. */
export function isSameAddress(a: string, b: string): boolean {
	const folded = foldAddress(a);
	return folded.length > 0 && folded === foldAddress(b);
}
