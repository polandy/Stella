import { viewerOf } from '../shared/idea-on-person';
import type { GiftActor } from './gifts';
import { entryOf, type StockDeps } from './stock';

// Taking back an add that raised an item already there (docs/dev/02 §2.25.17), for the undo of a change set.

/** Lower an item by what an add raised it; false, with nothing written, when the member no longer sees it or fewer pieces are free. */
export async function takeBackRaise(
	deps: Pick<StockDeps, 'stock' | 'clock'>,
	actor: GiftActor,
	{ stockItemId, by }: { stockItemId: string; by: number }
): Promise<boolean> {
	const read = await deps.stock.findVisibleTo(viewerOf(actor), stockItemId);
	if (!read) return false;
	const { count, assigned } = entryOf(read);
	// The bound of `editStockItem`: never below the pieces they see handed out, nor to none.
	if (count - by < Math.max(1, assigned)) return false;
	await deps.stock.update(actor.householdId, {
		...read.item,
		count: read.item.count - by,
		updatedAt: deps.clock.now()
	});
	return true;
}
