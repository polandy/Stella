/** What the page's answers can carry when one is refused. */
export interface Refusable {
	todoTickError?: unknown;
	planTickError?: unknown;
	planRowError?: { message: string } | null;
	dateError?: unknown;
}

/** The refusal to say above the list, or null. */
export function refusalOf(form: Refusable | null): string | null {
	const said = form?.todoTickError ?? form?.planTickError ?? form?.planRowError?.message;
	const refusal = said ?? form?.dateError;
	return refusal === undefined ? null : String(refusal);
}
