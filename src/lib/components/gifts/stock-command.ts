import * as v from 'valibot';
import type { CommandDraft } from '#lib/commands/commands.js';
import { StockAddSchema } from '#lib/commands/stock-payloads.js';
import { titleToSave } from '#lib/gifts/code-form.js';
import { readProductCode } from '#lib/gifts/product-code.js';
import { STOCK_MAX_AGE, STOCK_MAX_COUNT, wholeFromForm } from '#lib/gifts/stock.js';
import { valueFromForm } from '#lib/gifts/value.js';
import type { Translate } from '#lib/i18n/translate.js';

// The stock form as the `stock.add` command the outbox keeps (docs/dev/02 §2.25.17, §2.18); the form action reads it the same way.

/** What the form says of the item; a code or description it did not send is undefined, an empty one null. */
export type StockContent = v.InferInput<typeof StockAddSchema>;

/** The number field a member got wrong; `ages` is a range the wrong way round. */
export type StockFieldMistake = 'count' | 'value' | 'age' | 'ages';

export type StockFormReading =
	{ ok: true; content: StockContent } | { ok: false; mistake: StockFieldMistake };

const text = (data: FormData, key: string): string | null => {
	const value = String(data.get(key) ?? '').trim();
	return value.length > 0 ? value : null;
};

const textIfSent = (data: FormData, key: string) => (data.has(key) ? text(data, key) : undefined);

const inRange = (n: number | null, low: number, high: number) =>
	n === null || (n >= low && n <= high);

/** The fields as the item they describe, or the number field that is not one yet; the title and the link are the schema's to judge. */
export function readStockForm(data: FormData): StockFormReading {
	const count = wholeFromForm(text(data, 'count'));
	if (count === null || count === 'invalid' || !inRange(count, 1, STOCK_MAX_COUNT))
		return { ok: false, mistake: 'count' };
	const value = valueFromForm(text(data, 'value'));
	if (value === 'invalid') return { ok: false, mistake: 'value' };
	const ageFrom = wholeFromForm(text(data, 'ageFrom'));
	const ageTo = wholeFromForm(text(data, 'ageTo'));
	if (ageFrom === 'invalid' || ageTo === 'invalid') return { ok: false, mistake: 'age' };
	if (!inRange(ageFrom, 1, STOCK_MAX_AGE) || !inRange(ageTo, 1, STOCK_MAX_AGE))
		return { ok: false, mistake: 'age' };
	if (ageFrom !== null && ageTo !== null && ageTo < ageFrom) return { ok: false, mistake: 'ages' };
	return {
		ok: true,
		content: {
			title: text(data, 'title') ?? '',
			note: text(data, 'note'),
			url: text(data, 'url'),
			value,
			count,
			ageFrom,
			ageTo,
			boughtOn: text(data, 'boughtOn'),
			boughtAt: text(data, 'boughtAt'),
			storedAt: text(data, 'storedAt'),
			ean: textIfSent(data, 'ean'),
			description: textIfSent(data, 'description'),
			visibility: text(data, 'visibility') === 'private' ? 'private' : 'shared'
		}
	};
}

/** Whether anything the form folds under *More* is filled in, so it opens unfolded. */
export function holdsMoreFields(item: StockFormItem | null): boolean {
	if (item === null) return false;
	const folded = [item.note, item.url, item.value, item.ageFrom, item.ageTo, item.boughtAt];
	return folded.some((field) => field !== null);
}

/** What the code means for a save: normalised, the title where none is typed, and for one more of `stored` its title and no description. */
export function fillFromCode(data: FormData, stored: string | null): void {
	const typedTitle = stored ?? String(data.get('title') ?? '');
	const ean = String(data.get('ean') ?? '');
	data.set('title', titleToSave({ typedTitle, text: ean }));
	const reading = readProductCode(ean);
	if (reading.ok) data.set('ean', reading.code);
	if (stored !== null) data.delete('description');
}

/** As much of an item as the edit form starts from. */
export interface StockFormItem {
	id: string;
	createdBy: string;
	visibility: 'shared' | 'private';
	title: string;
	note: string | null;
	url: string | null;
	value: number | null;
	count: number;
	ageFrom: number | null;
	ageTo: number | null;
	boughtOn: string | null;
	boughtAt: string | null;
	storedAt: string | null;
	ean: string | null;
	description: string | null;
	photoId: string | null;
	/** The day it was captured, in the household's calendar. */
	addedOn: string;
}

/** The add form as a command, or null when a field is not right yet: the form then posts, and the action says why. */
export function stockAddCommand(
	data: FormData,
	id: string
): Extract<CommandDraft, { type: 'stock.add' }> | null {
	const reading = readStockForm(data);
	if (!reading.ok) return null;
	const parsed = v.safeParse(StockAddSchema, reading.content);
	return parsed.success ? { id, type: 'stock.add', payload: parsed.output } : null;
}

// Without `raisedBy` for an add applied before a code could raise an item.
const StockAddedSchema = v.object({
	stockItemId: v.string(),
	raisedBy: v.optional(v.nullable(v.number()), null)
});
export type StockAdded = v.InferOutput<typeof StockAddedSchema>;

/** What `stock.add` answered. */
export const parseStockAdded = (result: unknown): StockAdded => v.parse(StockAddedSchema, result);

/** What the toast says of an add: a new item as typed, a raised one by its stored title and place. */
export function stockAddedText(
	t: Translate,
	{ stockItemId, raisedBy }: StockAdded,
	typedTitle: string,
	items: readonly Pick<StockFormItem, 'id' | 'title' | 'storedAt'>[]
): string {
	if (raisedBy === null) return t('gifts.stock.added', { title: typedTitle });
	const raised = items.find((item) => item.id === stockItemId);
	if (!raised) return t('components.saved');
	return t('gifts.stock.raised', { count: raisedBy, title: raised.title, place: raised.storedAt });
}
