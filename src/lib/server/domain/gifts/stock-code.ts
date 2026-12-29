import { readProductCode } from '../../../gifts/product-code';
import type { Viewer } from '../../access/visibility';
import { lookUpProduct, type ProductSource, type ProductSourceName } from './product-lookup';
import { entryOf, stockItemToRaise, type StockDeps, type StockEntry } from './stock';

// A typed or scanned code looked up for the stock form (docs/dev/02 §2.25.17): the stock first, then the sources.

export interface StockCodeDeps {
	stock: Pick<StockDeps['stock'], 'listVisibleTo'>;
	/** Null when looking up is switched off. */
	productSources: readonly ProductSource[] | null;
	/** The first picture the addresses yield as a small JPEG, or null; never rejects. */
	productPicture: ((addresses: readonly string[]) => Promise<Uint8Array | null>) | null;
}

export type StockCodeAnswer =
	| { status: 'badCode' }
	| {
			status: 'inStock';
			item: Pick<StockEntry, 'id' | 'title' | 'count' | 'free' | 'storedAt' | 'photoId'>;
	  }
	| {
			status: 'found';
			title: string;
			source: ProductSourceName;
			/** A `data:` address: the device never loads a picture from a source. */
			picture: string | null;
			description: string | null;
	  }
	| { status: 'unknown' | 'unavailable' | 'off' };

export async function lookUpStockCode(
	deps: StockCodeDeps,
	viewer: Viewer,
	input: { code: string | null; private: boolean }
): Promise<StockCodeAnswer> {
	const reading = readProductCode(input.code);
	if (!reading.ok) return { status: 'badCode' };

	const match = await stockItemToRaise(deps.stock, viewer, {
		ean: reading.code,
		visibility: input.private ? 'private' : 'shared'
	});
	if (match) {
		const { id, title, count, free, storedAt, photoId } = entryOf(match);
		return { status: 'inStock', item: { id, title, count, free, storedAt, photoId } };
	}

	if (!deps.productSources) return { status: 'off' };
	const lookup = await lookUpProduct(deps.productSources, reading.code);
	if (lookup.status !== 'found') return lookup;
	const { title, source, pictures, description } = lookup;
	const jpeg = (await deps.productPicture?.(pictures)) ?? null;
	return {
		status: 'found',
		title,
		source,
		picture: jpeg && `data:image/jpeg;base64,${Buffer.from(jpeg).toString('base64')}`,
		description
	};
}
