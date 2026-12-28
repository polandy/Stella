import { foldName } from '../immich/match';
import { isNear } from './records';

// Some words of a longer text replaced, the rest left as it stands (docs/dev/02 §2.28.16).

interface Span {
	start: number;
	end: number;
}

const spansOf = (text: string) =>
	[...text.matchAll(/[\p{L}\p{N}]+/gu)].map((match) => ({
		word: foldName(match[0]),
		start: match.index,
		end: match.index + match[0].length
	}));

/** Where the words of `said` stand one after the other in `text`, none overlapping. */
function placesOf(text: string, said: string, fits: (a: string, b: string) => boolean): Span[] {
	const words = spansOf(text);
	const wanted = spansOf(said).map(({ word }) => word);
	const places: Span[] = [];
	if (wanted.length === 0) return places;
	for (let at = 0; at + wanted.length <= words.length; at++) {
		const window = words.slice(at, at + wanted.length);
		if (!window.every(({ word }, index) => fits(word, wanted[index] ?? ''))) continue;
		places.push({ start: window[0]?.start ?? 0, end: window.at(-1)?.end ?? 0 });
		at += wanted.length - 1;
	}
	return places;
}

const same = (a: string, b: string) => a === b;

/** `now` in the place of `was` in `text`; the text itself when it says so already, null when `was` is not found there. Without `was` the whole text is replaced. */
export function reworded(text: string, was: string, now: string): string | null {
	const wording = now.trim();
	if (!wording) return null;
	if (spansOf(was).length === 0) return wording;
	const exact = placesOf(text, was, same);
	const isThere = placesOf(text, wording, same).length > 0;
	// *Zoo* made *Zoo Zürich* is found again in the text that already says it.
	if (isThere && (exact.length === 0 || placesOf(wording, was, same).length > 0)) return text;
	const near = exact.length > 0 ? [] : placesOf(text, was, isNear);
	const places = near.length === 1 ? near : exact;
	if (places.length === 0) return null;
	return places.reduceRight((left, { start, end }) => {
		const after = left.slice(end);
		// The new words may bring the full stop the text has already.
		const stop = /[.!?,;:]$/.exec(wording)?.[0];
		const words = stop && after.startsWith(stop) ? wording.slice(0, -1) : wording;
		return left.slice(0, start) + words + after;
	}, text);
}
