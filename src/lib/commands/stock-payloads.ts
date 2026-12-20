import * as v from 'valibot';
import { MAX_VALUE } from '../gifts/value';
import { nonEmpty, optionalText, requiredText, visibility } from './payload-fields';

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
	visibility
};

/** Presents bought ahead, for nobody yet. */
export const StockAddSchema = v.object(stockContent);

/** An item rewritten; the count is the one the member is shown. */
export const StockEditSchema = v.object({ stockItemId: nonEmpty, ...stockContent });

/** An item taken out of the stock; its gifts stay with their people. */
export const StockRemoveSchema = v.object({ stockItemId: nonEmpty });
