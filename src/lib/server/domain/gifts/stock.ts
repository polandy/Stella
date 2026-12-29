import type { Logger } from '../../log/logger';
import { deleteLeftFiles } from '../left-files';
import { FULL_DATE_SHAPE, isRealCalendarDay } from '../../../dates/calendar';
import { dayOfInstant, todayFor } from '../../../dates/today';
import { RECEIPT_RETENTION_MS } from '../../../commands/retention';
import { readProductCode } from '../../../gifts/product-code';
import {
	descriptionText,
	STOCK_DESCRIPTION_MAX,
	STOCK_MAX_AGE,
	STOCK_MAX_COUNT
} from '../../../gifts/stock';
import { phrase } from '../../../i18n/phrase';
import { TranslatableError } from '../../../i18n/translatable';
import type { GiftState } from '../../../gifts/gifts';
import type { When } from '../../../when/when';
import type { Visibility, Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import type { MediaStore } from '../media/avatars';
import { orNull, viewerOf } from '../shared/idea-on-person';
import { InvalidGiftError, titleOf, urlOf, type GiftActor } from './gifts';

// The household's stock of presents bought ahead (docs/dev/02 §2.25.17): a box of `count` alike, read through the gifts taken from it.

/** One stock item as stored; `count` is every piece bought, whoever may see the gifts some became. */
export interface StockItem {
	id: string;
	householdId: string;
	createdBy: string;
	visibility: Visibility;
	title: string;
	note: string | null;
	url: string | null;
	/** Per piece, whole units of `GIFT_CURRENCY`. */
	value: number | null;
	count: number;
	ageFrom: number | null;
	ageTo: number | null;
	boughtOn: string | null;
	boughtAt: string | null;
	storedAt: string | null;
	/** Checked digits, a UPC-A as EAN-13. */
	ean: string | null;
	description: string | null;
	createdAt: number;
	updatedAt: number;
}

/** A stock item as one member's reads return it: the stored item and its pieces counted for them. */
export interface StockRead {
	item: StockItem;
	/** Pieces that are gifts the member may not see (a surprise kept from them, another's private gift). */
	hidden: number;
	/** Pieces the member may see, in any state. */
	assigned: number;
	/** Of those, the ones given. */
	given: number;
	/** Its picture, served to whoever sees the item. */
	photoId: string | null;
}

/** A piece handed out, as the member may see its gift: for whom, for when, given or not. */
export interface StockPiece {
	stockItemId: string;
	giftId: string;
	contactId: string;
	contactName: string;
	avatarPhotoId: string | null;
	state: GiftState;
	/** What it is meant for while open (§2.25.8); null for *now*, and once given. */
	when: When | null;
	givenOn: string | null;
}

/** A stock item as a member is shown it: never more than they may see (§2.25.17). */
export type StockEntry = Omit<StockItem, 'householdId' | 'count'> & {
	/** Bought, less the pieces hidden from the member. */
	count: number;
	/** Not yet a gift of anyone's: `count` less the pieces they see. */
	free: number;
	assigned: number;
	given: number;
	/** Nothing free and every piece given: folded under *Given away*. */
	usedUp: boolean;
	/** The calendar day it was first added, `YYYY-MM-DD`. */
	addedOn: string;
	photoId: string | null;
	/** The pieces the member may see, open ones first. */
	pieces: StockPiece[];
};

/** Port the domain owns; the Drizzle adapter reads through `stockItemVisibleTo`. */
export interface StockRepository {
	insert(item: StockItem): Promise<void>;
	/** The items the viewer may see, newest first. */
	listVisibleTo(viewer: Viewer): Promise<StockRead[]>;
	findVisibleTo(viewer: Viewer, id: string): Promise<StockRead | null>;
	/** Its picture takes on the item's visibility. */
	update(householdId: string, item: StockItem): Promise<void>;
	/** Its gifts let go of it first and stay with their people; then the item goes with its picture, whose file is returned. */
	remove(householdId: string, id: string): Promise<string | null>;
	/** The gifts taken from these items that the viewer may see, open ones first, then by day given. */
	piecesVisibleTo(viewer: Viewer, stockItemIds: readonly string[]): Promise<StockPiece[]>;
}

export interface StockDeps {
	stock: StockRepository;
	/** Where the file of a removed item's picture is deleted. */
	media: Pick<MediaStore, 'delete'>;
	ids: IdGenerator;
	clock: Clock;
	log: Pick<Logger, 'error'>;
}

/** What a stock item says, as a form or a command hands it over. */
export interface StockContent {
	title: string;
	note: string | null;
	url: string | null;
	value?: number | null;
	count: number;
	ageFrom?: number | null;
	ageTo?: number | null;
	boughtOn?: string | null;
	boughtAt?: string | null;
	storedAt?: string | null;
	ean?: string | null | undefined;
	description?: string | null | undefined;
	visibility: Visibility;
}

/** A code or description left out stays as stored; null clears it. */
export interface EditStockInput extends StockContent {
	stockItemId: string;
}

/** The item is not one the member can see (any more): removed, or made private by its author. */
export class StockItemGoneError extends TranslatableError {
	constructor() {
		super(phrase('errors.stock.gone'), 'StockItemGoneError');
	}
}

const wholeIn = (n: number, low: number, high: number) =>
	Number.isInteger(n) && n >= low && n <= high;

export function countOf(count: number, least: number): number {
	if (!wholeIn(count, 1, STOCK_MAX_COUNT))
		throw new InvalidGiftError(phrase('errors.stock.badCount', { max: STOCK_MAX_COUNT }));
	if (count < least)
		throw new InvalidGiftError(phrase('errors.stock.belowAssigned', { count: least }));
	return count;
}

function agesOf(
	from: number | null,
	to: number | null
): { ageFrom: number | null; ageTo: number | null } {
	for (const age of [from, to])
		if (age !== null && !wholeIn(age, 1, STOCK_MAX_AGE))
			throw new InvalidGiftError(phrase('errors.stock.badAge', { max: STOCK_MAX_AGE }));
	if (from !== null && to !== null && to < from)
		throw new InvalidGiftError(phrase('errors.stock.agesReversed'));
	return { ageFrom: from, ageTo: to };
}

function boughtOnOf(raw: string | null, today: string): string | null {
	const day = orNull(raw);
	if (day === null) return null;
	if (!FULL_DATE_SHAPE.test(day) || !isRealCalendarDay(day))
		throw new InvalidGiftError(phrase('errors.gift.noSuchDay', { day }));
	if (day > today) throw new InvalidGiftError(phrase('errors.stock.boughtLater'));
	return day;
}

export function eanOf(raw: string | null): string | null {
	const reading = readProductCode(raw);
	if (reading.ok) return reading.code;
	if (reading.reason === 'empty') return null;
	throw new InvalidGiftError(
		phrase(reading.reason === 'shape' ? 'errors.stock.badCodeShape' : 'errors.stock.badCode')
	);
}

export function descriptionOf(raw: string | null): string | null {
	const text = descriptionText(raw);
	if (text !== null && text.length > STOCK_DESCRIPTION_MAX)
		throw new InvalidGiftError(
			phrase('errors.stock.longDescription', { max: STOCK_DESCRIPTION_MAX })
		);
	return text;
}

/** What an item says once checked; `least` is the fewest it may count. */
function checked(content: StockContent, least: number, today: string) {
	return {
		title: titleOf(content.title),
		note: orNull(content.note),
		url: urlOf(content.url),
		value: content.value ?? null,
		count: countOf(content.count, least),
		...agesOf(content.ageFrom ?? null, content.ageTo ?? null),
		boughtOn: boughtOnOf(content.boughtOn ?? null, today),
		boughtAt: orNull(content.boughtAt ?? null),
		storedAt: orNull(content.storedAt ?? null),
		ean: eanOf(content.ean ?? null),
		description: descriptionOf(content.description ?? null)
	};
}

/** The item as this member is shown it, with the pieces they may see. */
export function entryOf(
	{ item, hidden, assigned, given, photoId }: StockRead,
	pieces: readonly StockPiece[] = []
): StockEntry {
	const { householdId: _household, count: stored, ...rest } = item;
	const count = stored - hidden;
	const free = Math.max(0, count - assigned);
	return {
		...rest,
		count,
		free,
		assigned,
		given,
		usedUp: free === 0 && given === assigned,
		addedOn: dayOfInstant(item.createdAt),
		photoId,
		pieces: pieces.filter((piece) => piece.stockItemId === item.id)
	};
}

export async function requireVisibleStockItem(
	deps: Pick<StockDeps, 'stock'>,
	actor: GiftActor,
	id: string
): Promise<StockRead> {
	const read = await deps.stock.findVisibleTo(viewerOf(actor), id);
	if (!read) throw new StockItemGoneError();
	return read;
}

/** The item an add with this code raises: the newest the viewer is shown with the same code and visibility; none without a code that reads. */
export async function stockItemToRaise(
	stock: Pick<StockRepository, 'listVisibleTo'>,
	viewer: Viewer,
	{ ean, visibility }: Pick<StockContent, 'ean' | 'visibility'>
): Promise<StockRead | null> {
	const reading = readProductCode(ean);
	if (!reading.ok) return null;
	const reads = await stock.listVisibleTo(viewer);
	return (
		reads.find(({ item }) => item.ean === reading.code && item.visibility === visibility) ?? null
	);
}

/** When the member added it: a kept add's own time, unless its device's clock runs ahead or it is older than any receipt. */
const capturedAt = (now: number, issuedAt: number | undefined): number =>
	issuedAt !== undefined && issuedAt <= now && issuedAt >= now - RECEIPT_RETENTION_MS
		? issuedAt
		: now;

/** Note presents bought ahead for nobody yet; a code the stock already shows the author raises that item's count by `raisedBy` and changes nothing else of it. */
export async function addStockItem(
	deps: Omit<StockDeps, 'media'>,
	author: GiftActor,
	input: StockContent,
	issuedAt?: number
): Promise<{ stockItemId: string; raisedBy: number | null }> {
	const now = deps.clock.now();
	const content = checked(input, 1, todayFor(deps.clock));
	const match = await stockItemToRaise(deps.stock, viewerOf(author), input);
	if (match) {
		const { item } = match;
		const count = countOf(item.count + content.count, 1);
		await deps.stock.update(author.householdId, { ...item, count, updatedAt: now });
		return { stockItemId: item.id, raisedBy: content.count };
	}
	const item: StockItem = {
		id: deps.ids.next(),
		householdId: author.householdId,
		createdBy: author.userId,
		visibility: input.visibility,
		...content,
		createdAt: capturedAt(now, issuedAt),
		updatedAt: now
	};
	await deps.stock.insert(item);
	return { stockItemId: item.id, raisedBy: null };
}

/** Rewrite an item the member can see; only its author may change who sees it. The count is the one they are shown: pieces hidden from them stay counted on top, and it never drops below the pieces they see handed out nor stores more than STOCK_MAX_COUNT. */
export async function editStockItem(
	deps: StockDeps,
	editor: GiftActor,
	input: EditStockInput
): Promise<{ stockItemId: string }> {
	const read = await requireVisibleStockItem(deps, editor, input.stockItemId);
	const { item, hidden, assigned } = read;
	const { ean = item.ean, description = item.description } = input;
	const content = checked(
		{ ...input, ean, description },
		Math.max(1, assigned),
		todayFor(deps.clock)
	);
	const count = content.count + hidden;
	// The plain bound, not one less the hidden pieces: a smaller limit would give a surprise away.
	if (count > STOCK_MAX_COUNT)
		throw new InvalidGiftError(phrase('errors.stock.badCount', { max: STOCK_MAX_COUNT }));
	await deps.stock.update(editor.householdId, {
		...item,
		...content,
		count,
		visibility: item.createdBy === editor.userId ? input.visibility : item.visibility,
		updatedAt: deps.clock.now()
	});
	return { stockItemId: item.id };
}

/** Remove an item the member can see: its free pieces and its picture go, its gifts stay with their people. */
export async function removeStockItem(
	deps: Pick<StockDeps, 'stock' | 'media' | 'log'>,
	actor: GiftActor,
	input: { stockItemId: string }
): Promise<{ stockItemId: string }> {
	const { item } = await requireVisibleStockItem(deps, actor, input.stockItemId);
	const file = await deps.stock.remove(actor.householdId, item.id);
	if (file !== null) await deleteLeftFiles(deps, [file]);
	return { stockItemId: item.id };
}

/** The stock as the member sees it, newest first. */
export async function listStock(
	deps: Pick<StockDeps, 'stock'>,
	viewer: Viewer
): Promise<StockEntry[]> {
	const reads = await deps.stock.listVisibleTo(viewer);
	const pieces = await deps.stock.piecesVisibleTo(
		viewer,
		reads.map((read) => read.item.id)
	);
	return reads.map((read) => entryOf(read, pieces));
}
