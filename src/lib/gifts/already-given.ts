import type { GiftState } from './gifts';
import type { GiverView } from './giver';
import { foldForSearch } from '../search/fold';

// The *already given* hint (docs/dev/02 §2.25.2) is pure for every keystroke, and a hint, not a block: a second tin of tea can be on purpose.

/** What the hint needs of a gift on the person's card. */
export interface GiftOnRecord {
	id: string;
	state: GiftState;
	title: string;
	givenOn: string | null;
	occasion: string | null;
	/** Who gave it, as the reader may know them; the hint names them. */
	giver: GiverView;
}

/** Fewer letters than this would find a match in almost any title. */
const MIN_LETTERS = 3;

/** Case and accents folded and spaces evened, the way the name matcher reads a name. */
const fold = (value: string) => foldForSearch(value).replace(/\s+/g, ' ').trim();

/** The gift already given this person that `typed` looks like (one title inside the other), the latest of several, or null; `except` is the gift being rewritten. */
export function alreadyGiven<T extends GiftOnRecord>(
	typed: string,
	gifts: readonly T[],
	except?: string
): T | null {
	const query = fold(typed);
	if (query.length < MIN_LETTERS) return null;
	let latest: T | null = null;
	for (const gift of gifts) {
		if (gift.state !== 'given' || gift.id === except) continue;
		const title = fold(gift.title);
		const matches = title.includes(query) || (title.length >= MIN_LETTERS && query.includes(title));
		if (matches && (latest === null || (gift.givenOn ?? '') > (latest.givenOn ?? ''))) {
			latest = gift;
		}
	}
	return latest;
}
