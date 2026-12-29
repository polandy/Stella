import type { ProductHit, ProductSource } from '../domain/gifts/product-lookup';

// The demo household's product source and picture (`SEED_DEMO`): two codes, nothing leaves the machine.

const PICTURE_ADDRESS = 'demo:box';

const PICTURE =
	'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';

const HITS = new Map<string, Pick<ProductHit, 'title' | 'brand' | 'description'>>([
	[
		'4002051741938',
		{
			title: 'Abgestaubt!',
			brand: 'Kosmos',
			description: 'Schnelles Kartenspiel für 2 bis 6 Personen ab 7 Jahren.'
		}
	],
	['4005556264469', { title: 'Das verrückte Labyrinth', brand: 'Ravensburger', description: null }]
]);

export const demoSource: ProductSource = async (code) => {
	const hit = HITS.get(code);
	return hit ? { ...hit, source: 'demo', pictures: [PICTURE_ADDRESS] } : null;
};

/** One drawn box for either demo code. */
export async function demoPicture(addresses: readonly string[]): Promise<Uint8Array | null> {
	return addresses.includes(PICTURE_ADDRESS)
		? Uint8Array.from(Buffer.from(PICTURE, 'base64'))
		: null;
}
