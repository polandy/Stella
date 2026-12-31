import { foldForSearch as fold, foldSnippetChar } from '../search/fold';
import { matchedByName, type NamedPerson } from './name-first';

/** The text a match was found in, split around the match so the page can mark it. */
export interface FoundText {
	/** `met` is how or where they were met, which the row names. */
	field: 'description' | 'met';
	before: string;
	match: string;
	after: string;
}

interface FindablePerson extends NamedPerson {
	description?: string | null;
	howWeMet?: string | null;
	metPlace?: string | null;
}

/** Fold character by character so positions align 1:1 with the original text. */
function foldCharByChar(text: string): string {
	let result = '';
	for (const ch of text) result += foldSnippetChar(ch);
	return result;
}

const startsWord = (folded: string, at: number) =>
	at === 0 || !/[\p{L}\p{N}]/u.test(folded[at - 1] ?? '');

/** Where `word` stands in `folded`, the start of a word before the inside of one; -1 when nowhere. */
function findBestMatch(folded: string, word: string): number {
	const first = folded.indexOf(word);
	for (let at = first; at >= 0; at = folded.indexOf(word, at + 1))
		if (startsWord(folded, at)) return at;
	return first;
}

/** A lead longer than this is cut, so a phone's one line still shows the match. */
const LONGEST_LEAD = 24;
/** What a cut lead keeps at least. */
const KEPT_LEAD = 12;

/** Cut a long lead at a word, or inside one too long to keep. */
function cutLead(before: string): string {
	if (before.length <= LONGEST_LEAD) return before;
	const fromWord = before.slice(before.lastIndexOf(' ', before.length - KEPT_LEAD) + 1);
	// By character, so an emoji is never cut in half.
	const kept =
		fromWord.length <= LONGEST_LEAD ? fromWord : Array.from(before).slice(-KEPT_LEAD).join('');
	return `…${kept}`;
}

/** The snippet that explains a detail-field match, or null when a name already does. */
export function foundText(person: FindablePerson, query: string): FoundText | null {
	if (matchedByName(person, query)) return null;
	// Folded before it is split: a decomposed accent would cut the word in two.
	const words = fold(query).match(/[\p{L}\p{N}]+/gu) ?? [];
	const unmatched = words.filter((word) => !matchedByName(person, word));

	const candidates: Array<{ text: string | null | undefined; field: 'description' | 'met' }> = [
		{ text: person.description, field: 'description' },
		{ text: person.howWeMet, field: 'met' },
		{ text: person.metPlace, field: 'met' }
	];

	for (const { text, field } of candidates) {
		const line = (text ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
		const folded = foldCharByChar(line);
		const places = unmatched
			.map((word) => ({ word, at: findBestMatch(folded, word) }))
			.filter(({ at }) => at >= 0);
		const best = places.find(({ at }) => startsWord(folded, at)) ?? places[0];
		if (!best) continue;
		const end = best.at + best.word.length;
		return {
			field,
			before: cutLead(line.slice(0, best.at)),
			match: line.slice(best.at, end),
			after: line.slice(end)
		};
	}
	return null;
}
