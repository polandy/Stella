import type { ProductSource, ProductSourceName } from '../domain/gifts/product-lookup';

/** The source, logging a failure by its name and status, never the code. */
export function logged(
	name: ProductSourceName,
	source: ProductSource,
	log: (line: string) => void = (line) => console.warn(line)
): ProductSource {
	return async (code) => {
		try {
			return await source(code);
		} catch (error) {
			// Only the adapters' own message is known not to quote the request.
			const reason =
				error instanceof Error && error.message.startsWith(`${name} answered `)
					? error.message
					: `${name} ${error instanceof Error ? error.name : 'failed'}`;
			log(`product lookup failed: ${reason}`);
			throw error;
		}
	};
}
