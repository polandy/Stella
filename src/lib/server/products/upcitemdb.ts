import { productText, type ProductHit, type ProductSource } from '../domain/gifts/product-lookup';
import { readCapped } from '../http/read-capped';

// UPCitemdb's free lookup as a `ProductSource`.

const TIMEOUT_MS = 4_000;
const MAX_BYTES = 64 * 1024;
const MAX_PICTURES = 3;

/** The free lookup of a product code. */
export function upcitemdbUrl(code: string): string {
	return `https://api.upcitemdb.com/prod/trial/lookup?upc=${code}`;
}

/** The hit in an answer's first item, or null. */
export function readUpcitemdbAnswer(answer: unknown): ProductHit | null {
	if (typeof answer !== 'object' || answer === null || !('items' in answer)) return null;
	if (!Array.isArray(answer.items)) return null;
	const item: unknown = answer.items[0];
	if (typeof item !== 'object' || item === null || !('title' in item)) return null;
	const title = typeof item.title === 'string' ? item.title.trim() : '';
	if (title === '') return null;
	const brand = 'brand' in item && typeof item.brand === 'string' ? item.brand.trim() : '';
	const images: unknown[] = 'images' in item && Array.isArray(item.images) ? item.images : [];
	return {
		title,
		brand: brand || null,
		source: 'upcitemdb',
		pictures: images
			.filter((url): url is string => typeof url === 'string' && url.startsWith('https://'))
			.slice(0, MAX_PICTURES),
		description:
			'description' in item && typeof item.description === 'string'
				? productText(item.description)
				: null
	};
}

/** What the adapter is built from. */
export interface UpcitemdbSourceOptions {
	/** So the request identifies itself. */
	version: string;
	/** Overridable for tests; defaults to the platform's `fetch`. */
	fetch?: typeof globalThis.fetch;
}

/** Looks a code up at UPCitemdb. */
export function createUpcitemdbSource({
	version,
	fetch = globalThis.fetch
}: UpcitemdbSourceOptions): ProductSource {
	return async (code) => {
		const response = await fetch(upcitemdbUrl(code), {
			headers: { accept: 'application/json', 'user-agent': `Stella/${version}` },
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
		if (!response.ok) throw new Error(`upcitemdb answered ${response.status}`);
		return readUpcitemdbAnswer(
			JSON.parse(new TextDecoder().decode(await readCapped(response, MAX_BYTES)))
		);
	};
}
