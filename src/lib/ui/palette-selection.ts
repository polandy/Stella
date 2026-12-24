import type { PaletteRow } from './command-palette';

const rowKey = (row: PaletteRow): string => `${row.kind}:${row.id}`;

/** The index the highlighted row has in the new rows: the same row stays highlighted when others arrive around it; a row that is gone leaves the highlight on the nearest real one. */
export function keepSelection(
	before: readonly PaletteRow[],
	selected: number,
	after: readonly PaletteRow[],
	/** The member moved the highlight by arrow or pointer; otherwise it stays on its position. */
	moved = true
): number {
	const last = Math.max(0, after.length - 1);
	if (!moved) return Math.min(selected, last);
	const kept = before[selected];
	if (kept) {
		const key = rowKey(kept);
		const at = after.findIndex((row) => rowKey(row) === key);
		if (at >= 0) return at;
	}
	return Math.min(selected, last);
}
