// The one folding every search shares, in the browser and the server alike (docs/dev/02 §2.9).

/**
 * Text as a search compares it: canonical decomposition, combining marks dropped, lower case — so
 * `aurelien` finds `Aurélien` and the other way round. It agrees letter for letter with the
 * search index's `unicode61 remove_diacritics 2` tokenizer, so a browser filter and the
 * server's full search find the same people; letters with no decomposition (ß, ø, ł, æ) stay.
 */
export function foldForSearch(text: string): string {
	return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** One character folded, or kept as is where its fold is not one character long, so an index into the folded text is one into the original. */
export function foldSnippetChar(ch: string): string {
	const folded = foldForSearch(ch);
	return folded.length === 1 ? folded : ch;
}
