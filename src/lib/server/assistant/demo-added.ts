import type { RawChange } from '../../assistant/reading';

// The demo model's cues for the slice 14 sentences (docs/dev/02 §2.28.14), one German and one English each.

const STOCK = /^(?:Ich habe (.+?) auf Vorrat gekauft|I bought (.+?) for the stock)$/i;
const PHONED =
	/^(?:(Gestern|Heute) mit (\p{Lu}\p{L}+) telefoniert|(Yesterday|Today) I phoned (\p{Lu}\p{L}+))$/u;
const GROUP =
	/^(\p{Lu}\p{L}+ (?:und|and) \p{Lu}\p{L}+) (?:wünschen sich (?:ein|eine|einen)|would like a) (.+)$/u;
const ASSIGN =
	/^(\p{Lu}\p{L}+) (?:schenk[te] (\p{Lu}\p{L}+) das|is giving (\p{Lu}\p{L}+) the) (.+)$/u;

const change = (action: string, fields: Partial<RawChange>): RawChange => ({
	person: null,
	other: null,
	relation: null,
	text: null,
	when: null,
	...fields,
	action
});

/** The change one of these sentences tells of; none for any other. */
export function addedOf(sentence: string): RawChange[] {
	const stock = STOCK.exec(sentence);
	if (stock) return [change('stock_add', { text: stock[1] ?? stock[2] ?? null })];
	const phoned = PHONED.exec(sentence);
	if (phoned)
		return [
			change('contact_log', {
				person: phoned[2] ?? phoned[4] ?? null,
				when: phoned[1] ?? phoned[3] ?? null
			})
		];
	const group = GROUP.exec(sentence);
	if (group) return [change('gift_group', { person: group[1] ?? null, text: group[2] ?? null })];
	const [, giver, german, english, title] = ASSIGN.exec(sentence) ?? [];
	return giver && title
		? [change('gift_assign', { person: german ?? english ?? null, other: giver, text: title })]
		: [];
}
