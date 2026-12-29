import * as v from 'valibot';
import { STOCK_MAX_COUNT } from '../gifts/stock';
import { STOCK_OCCASIONS } from '../gifts/stock-assign';
import { MAX_VALUE } from '../gifts/value';
import { giverChoice } from './gift-todo-payloads';
import { nonEmpty, optionalText, requiredText, textIfSent, visibility } from './payload-fields';

// What the stock commands carry (docs/dev/02 §2.25.17); the count, the ages and the day are the use-case's to judge, so a refusal reads as a sentence.

/** A whole number or none; its range is the use-case's. */
const optionalWhole = v.optional(v.nullable(v.pipe(v.number(), v.integer())), null);

const stockContent = {
	title: requiredText,
	note: optionalText,
	url: optionalText,
	/** What one piece was worth, whole units (§2.25.16); null for none. */
	value: v.optional(
		v.nullable(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_VALUE))),
		null
	),
	/** How many alike, 1 to `STOCK_MAX_COUNT`. */
	count: v.pipe(v.number(), v.integer()),
	ageFrom: optionalWhole,
	ageTo: optionalWhole,
	/** ISO `YYYY-MM-DD`, not after today. */
	boughtOn: optionalText,
	boughtAt: optionalText,
	storedAt: optionalText,
	/** The product code and the article's description; their bounds are the use-case's, as the count's. */
	ean: optionalText,
	description: optionalText,
	visibility
};

/** Presents bought ahead, for nobody yet. */
export const StockAddSchema = v.object(stockContent);

/** An item rewritten; the count is the one the member is shown. A code or description not sent stays as stored. */
export const StockEditSchema = v.object({
	stockItemId: nonEmpty,
	...stockContent,
	ean: textIfSent,
	description: textIfSent
});

/** Pieces handed to people, one each, for their next birthday, Christmas Eve or now; how many may go is the use-case's to judge. */
export const StockAssignSchema = v.object({
	stockItemId: nonEmpty,
	contactIds: v.pipe(v.array(nonEmpty), v.maxLength(STOCK_MAX_COUNT)),
	occasion: v.picklist(STOCK_OCCASIONS),
	/** Who gives them (§2.25.12); null or absent, *us*. */
	giver: v.optional(v.nullable(giverChoice), null),
	coGivers: v.optional(v.array(giverChoice))
});

/** An item taken out of the stock; its gifts stay with their people. */
export const StockRemoveSchema = v.object({ stockItemId: nonEmpty });

/** An item whose picture is about to be sent, or taken off. */
export const StockPictureSchema = v.object({ stockItemId: nonEmpty });
