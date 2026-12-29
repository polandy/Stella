import { withoutName } from '../../../gifts/stock';
import { imageSize } from '../media/image-size';
import { sniffImageMime } from '../media/avatars';
import { viewerOf } from '../shared/idea-on-person';
import type { GiftActor } from './gifts';
import { lookUpProduct, type ProductLookup, type ProductSource } from './product-lookup';
import { requireVisibleStockItem, StockItemGoneError, type StockRead } from './stock';
import type { StockCodeDeps } from './stock-code';
import { setStockPicture, type StockPictureDeps } from './stock-picture';

// *Look up names* (docs/dev/02 §2.25.17): the items whose name is still their code, asked for one after another.

/** The most items one press asks for: a source allows six calls a minute. */
export const NAMES_PER_PRESS = 6;

export type NameStockDeps = StockPictureDeps &
	Pick<StockCodeDeps, 'productSources' | 'productPicture'>;

async function nameless(
	deps: Pick<NameStockDeps, 'stock'>,
	actor: GiftActor
): Promise<StockRead[]> {
	const reads = await deps.stock.listVisibleTo(viewerOf(actor));
	return reads.filter(({ item }) => withoutName(item));
}

/** A picture is a bonus: whatever goes wrong with it, the name stands. */
async function keepPicture(
	deps: NameStockDeps,
	actor: GiftActor,
	stockItemId: string,
	addresses: readonly string[]
): Promise<void> {
	try {
		const image = await deps.productPicture?.(addresses);
		if (!image) return;
		const mime = sniffImageMime(image);
		const size = mime && imageSize(image, mime);
		if (!size) return;
		const upload = { image, thumb: new Uint8Array(), ...size };
		await setStockPicture(deps, actor, { stockItemId, upload, onlyIfNone: true });
	} catch (cause) {
		deps.log.error('a looked-up stock picture was not kept', { stockItemId }, cause);
	}
}

/** One item written with what was found, or moved to the back of the queue; whether it got a name. */
async function nameOne(
	deps: NameStockDeps,
	actor: GiftActor,
	stockItemId: string,
	lookup: ProductLookup
): Promise<boolean> {
	// Read again: the member may have named or removed it while the source was asked.
	const { item, photoId } = await requireVisibleStockItem(deps, actor, stockItemId);
	if (!withoutName(item)) return false;
	const tried = { ...item, updatedAt: deps.clock.now() };
	if (lookup.status !== 'found') {
		await deps.stock.update(actor.householdId, tried);
		return false;
	}
	// Not through `editStockItem`: its count check would refuse a box with more handed out than it counts, on every press.
	await deps.stock.update(actor.householdId, {
		...tried,
		title: lookup.title,
		description: item.description ?? lookup.description
	});
	if (photoId === null) await keepPicture(deps, actor, stockItemId, lookup.pictures);
	return lookup.title !== item.ean;
}

/** Looks up the least recently tried of the nameless items the member sees; `left` is how many still are without one. */
export async function nameStockItems(
	deps: NameStockDeps,
	actor: GiftActor
): Promise<{ named: number; left: number }> {
	const sources: readonly ProductSource[] | null = deps.productSources;
	let named = 0;
	if (sources) {
		const due = (await nameless(deps, actor))
			.toSorted((a, b) => a.item.updatedAt - b.item.updatedAt)
			.slice(0, NAMES_PER_PRESS);
		for (const { item } of due) {
			const lookup = await lookUpProduct(sources, item.ean!);
			try {
				if (await nameOne(deps, actor, item.id, lookup)) named++;
			} catch (error) {
				if (!(error instanceof StockItemGoneError)) throw error;
			}
		}
	}
	return { named, left: (await nameless(deps, actor)).length };
}
