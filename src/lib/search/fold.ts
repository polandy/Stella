// The one folding every search shares, in the browser and the server alike (docs/dev/02 §2.9).

/** Latin letters the index's tokenizer keeps whole: their mark sits on a letter that has one already. */
const KEPT_WHOLE = 'ǠǡǢǣǮǯǼǽǾǿ';
const FOLDABLE_RUN = new RegExp(`[^${KEPT_WHOLE}]+`, 'gu');
const LATIN_MARKS = /(\p{Script=Latin})\p{M}+/gu;

/**
 * Text as a search compares it: a Latin letter's accents dropped, lower case — so `aurelien`
 * finds `Aurélien` and the other way round. It agrees letter for letter with the search index's
 * `unicode61 remove_diacritics 2` tokenizer, so a browser filter and the server's full search find
 * the same people: letters with no decomposition (ß, ø, ł, æ) and every other script's marks stay.
 */
export function foldForSearch(text: string): string {
	return text
		.normalize('NFC')
		.replace(FOLDABLE_RUN, (run) =>
			run.normalize('NFD').replace(LATIN_MARKS, '$1').normalize('NFC')
		)
		.toLowerCase();
}

/** One character folded, or kept as is where its fold is not one character long, so an index into the folded text is one into the original. */
export function foldSnippetChar(ch: string): string {
	const folded = foldForSearch(ch);
	return folded.length === 1 ? folded : ch;
}
