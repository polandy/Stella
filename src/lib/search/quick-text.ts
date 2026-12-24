/** Most characters of a moment's text a finder row shows. */
export const QUICK_TITLE_LIMIT = 70;

/** A text cut to the row's limit, with … where it was cut. */
export function cutForRow(text: string): string {
	const letters = [...text];
	return letters.length <= QUICK_TITLE_LIMIT
		? text
		: `${letters.slice(0, QUICK_TITLE_LIMIT).join('')}…`;
}
