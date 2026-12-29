import { FULL_DATE_SHAPE, isRealCalendarDay } from '../../../dates/calendar';
import { readProductCode } from '../../../gifts/product-code';
import {
	descriptionText,
	STOCK_DESCRIPTION_MAX,
	STOCK_MAX_AGE,
	STOCK_MAX_COUNT
} from '../../../gifts/stock';
import { storedValueOf } from '../../../gifts/value';
import type { RestoreContext } from './restore-context';
import { int, record, records, str, visibilityOf, type Row } from './restore-fields';
import type { PhotoPlan } from './restore-photos';
import { webLinkOf } from './restore-records';

// The stock of presents bought ahead (docs/dev/02 §2.25.17): an item needs its name; a gift whose item is missing stays, from nowhere.

const wholeIn = (n: number | null, low: number, high: number): n is number =>
	n !== null && n >= low && n <= high;

/** An age the form could have written, else none. */
const ageOf = (row: Row, key: string): number | null => {
	const age = int(row, key);
	return wholeIn(age, 1, STOCK_MAX_AGE) ? age : null;
};

/** The items to restore, and the gifts with each pointing only at one restored. */
export function planGiftStock(
	document: Row,
	gifts: readonly Row[],
	photos: Pick<PhotoPlan, 'add'>,
	ctx: RestoreContext
): { items: Row[]; gifts: Row[] } {
	const written = new Map<string, Row>();
	for (const item of records(document, 'gift_stock')) {
		const id = str(item, 'id');
		if (id === null || str(item, 'title') === null) {
			ctx.warn({ code: 'stockItemIncomplete' });
			continue;
		}
		written.set(id, item);
	}

	let lost = false;
	const pieces = new Map<string, number>();
	const placed = gifts.map((gift) => {
		const itemId = gift.stock_item_id;
		if (typeof itemId !== 'string') return gift;
		if (written.has(itemId)) {
			pieces.set(itemId, (pieces.get(itemId) ?? 0) + 1);
			return gift;
		}
		lost = true;
		return { ...gift, stock_item_id: null };
	});
	if (lost) ctx.warn({ code: 'stockItemMissing' });

	const items = [...written].map(([id, item]) => {
		const picture = record(item.photo);
		if (picture) {
			// One file for every size; who added it and when are the item's.
			const { visibility, author, created_at } = item;
			const row = { ...picture, thumb: picture.file, visibility, author, created_at };
			photos.add(row, { stockItemId: id });
		}
		const raw = int(item, 'count') ?? 1;
		const count = Math.min(STOCK_MAX_COUNT, Math.max(1, raw));
		let ageFrom = ageOf(item, 'age_from');
		let ageTo = ageOf(item, 'age_to');
		if (ageFrom !== null && ageTo !== null && ageTo < ageFrom) [ageFrom, ageTo] = [null, null];
		const boughtOn = str(item, 'bought_on');
		const code = readProductCode(str(item, 'ean'));
		return {
			id,
			household_id: ctx.householdId,
			created_by: ctx.author(item),
			visibility: visibilityOf(item),
			title: str(item, 'title'),
			note: str(item, 'note'),
			url: webLinkOf(str(item, 'url')),
			value: storedValueOf(item.value),
			// Never fewer than the gifts taken from it, so none is left over, and never more than the form takes.
			count: Math.min(STOCK_MAX_COUNT, Math.max(count, pieces.get(id) ?? 0)),
			age_from: ageFrom,
			age_to: ageTo,
			bought_on:
				boughtOn !== null && FULL_DATE_SHAPE.test(boughtOn) && isRealCalendarDay(boughtOn)
					? boughtOn
					: null,
			bought_at: str(item, 'bought_at'),
			stored_at: str(item, 'stored_at'),
			ean: code.ok ? code.code : null,
			// A cut through an emoji leaves half of it, a cut after a word its blank: both dropped.
			description:
				descriptionText(str(item, 'description'))
					?.slice(0, STOCK_DESCRIPTION_MAX)
					.replace(/\p{Cs}$/u, '')
					.trimEnd() ?? null,
			...ctx.stamps(item)
		};
	});
	return { items, gifts: placed };
}
