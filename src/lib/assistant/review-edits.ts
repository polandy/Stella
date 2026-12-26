import type { GiftOccasionPreset } from '../gifts/gifts';
import { foldName } from '../immich/match';
import { isNewPersonId } from './people';
import type { Review } from './review';

// The member's answers laid over the model's, one at a time (docs/dev/02 §2.28.1); `review.ts` reads them back.

/** The change that found no record, as the gift idea or the to-do it said instead. */
export const addedInstead = (review: Review, key: string): Review => ({
	...review,
	instead: review.instead.includes(key) ? review.instead : [...review.instead, key]
});

export const chosenAs = (review: Review, field: string, value: string): Review => ({
	...review,
	choices: { ...review.choices, [field]: value }
});

/** `now` is what the row showed, which may be the default. */
export const momentToggled = (review: Review, now: boolean): Review => ({
	...review,
	momentChoice: !now
});

/** A title is one line, though its field wraps. */
export const edited = (review: Review, key: string, text: string): Review => ({
	...review,
	edits: { ...review.edits, [key]: text.replace(/[\r\n]+/g, ' ') }
});

/** `key` is `id` on every row and in the moment's people that carry it: a name as written, or whom Stella took it for. */
export const settledAs = (review: Review, key: string, id: string): Review => ({
	...review,
	settled: { ...review.settled, [foldName(key)]: id },
	noGivers: review.noGivers.filter((none) => none !== foldName(key)),
	unticked: review.unticked.filter((one) => one !== id || !isNewPersonId(id)),
	// What was found on record was another person's; who has a new person's name stays expected.
	current: Object.fromEntries(Object.entries(review.current).filter(([one]) => isNewPersonId(one))),
	refused: {}
});

/** The giver known by `key` gives nothing here: their gifts are filed without a giver. */
export const withoutGiver = (review: Review, key: string): Review => ({
	...review,
	noGivers: [...review.noGivers, foldName(key)]
});

export const datedAs = (review: Review, key: string, day: string): Review => ({
	...review,
	days: { ...review.days, [key]: day }
});

/** One override put back as `earlier` had it, absent included: an editor left with Escape pins nothing. */
export function fieldRestored(
	review: Review,
	earlier: Review,
	key: string,
	field: 'edits' | 'days'
): Review {
	const { [key]: _dropped, ...others } = review[field];
	const was = earlier[field][key];
	return { ...review, [field]: was === undefined ? others : { ...others, [key]: was } };
}

export const occasionAs = (
	review: Review,
	key: string,
	occasion: GiftOccasionPreset | null
): Review => ({
	...review,
	occasions: { ...review.occasions, [key]: occasion }
});
