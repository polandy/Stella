import { foldForSearch } from '../search/fold';

// Filters existing values for a free-text field that suggests them without requiring a pick.

/** `options` matching `query`, values that start with it first; everything on an empty query. */
export function filterSuggestions(query: string, options: readonly string[]): string[] {
	const q = foldForSearch(query.trim());
	if (q === '') return [...options];
	return options
		.map((option) => ({ option, folded: foldForSearch(option) }))
		.filter(({ folded }) => folded.includes(q))
		.sort((a, b) => Number(b.folded.startsWith(q)) - Number(a.folded.startsWith(q)))
		.map(({ option }) => option);
}
