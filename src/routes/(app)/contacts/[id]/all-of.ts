// `Promise.all` over a record, so each result keeps its name instead of a position that silently breaks when a read is added.

type Settled<T extends Record<string, Promise<unknown>>> = { [K in keyof T]: Awaited<T[K]> };

/** Every promise in `promises`, settled together, each result under its own name. */
export async function allOf<T extends Record<string, Promise<unknown>>>(
	promises: T
): Promise<Settled<T>> {
	const names = Object.keys(promises) as (keyof T)[];
	const results = await Promise.all(names.map((name) => promises[name]));
	return Object.fromEntries(names.map((name, index) => [name, results[index]])) as Settled<T>;
}
