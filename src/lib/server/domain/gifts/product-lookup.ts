// A product looked up by its code through a list of sources, and a catalogue's text made plain.
import { STOCK_DESCRIPTION_MAX } from '../../../gifts/stock';

/** Where a hit can come from. */
export type ProductSourceName = 'dnb' | 'upcitemdb' | 'demo';

/** The most characters a description from a catalogue keeps. */
export const DESCRIPTION_MAX = STOCK_DESCRIPTION_MAX;

/** What one source says about a code. */
export interface ProductHit {
	title: string;
	brand: string | null;
	source: ProductSourceName;
	pictures: readonly string[];
	description: string | null;
}

/** Resolves a hit, or null when the source does not know the code; rejects when it cannot be reached. */
export type ProductSource = (code: string) => Promise<ProductHit | null>;

/** What asking all sources came to. */
export type ProductLookup =
	| {
			status: 'found';
			title: string;
			source: ProductSourceName;
			pictures: readonly string[];
			description: string | null;
	  }
	| { status: 'unknown' }
	| { status: 'unavailable' };

/** The title, with the brand behind it unless the title names it already. */
export function suggestedTitle(hit: Pick<ProductHit, 'title' | 'brand'>): string {
	const title = hit.title.trim();
	const brand = hit.brand?.trim() ?? '';
	if (brand === '' || title.toLowerCase().includes(brand.toLowerCase())) return title;
	return title + ' (' + brand + ')';
}

const NAMED: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	auml: 'ä',
	ouml: 'ö',
	uuml: 'ü',
	Auml: 'Ä',
	Ouml: 'Ö',
	Uuml: 'Ü',
	szlig: 'ß',
	ndash: '–',
	mdash: '—',
	hellip: '…'
};

function decodeEntity(_match: string, name: string): string {
	if (!name.startsWith('#')) return Object.hasOwn(NAMED, name) ? (NAMED[name] ?? ' ') : ' ';
	const hex = name[1] === 'x' || name[1] === 'X';
	const point = parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
	const valid = point > 0 && point <= 0x10ffff && (point < 0xd800 || point > 0xdfff);
	return valid ? String.fromCodePoint(point) : ' ';
}

/** Cuts at the last sentence end in the second half, else at a word. */
function shortened(text: string, max: number): string {
	for (let i = max - 1; i + 1 >= max / 2; i--) {
		if ('.!?…'.includes(text.charAt(i)) && text[i + 1] === ' ') return text.slice(0, i + 1);
	}
	const head = text.slice(0, max - 1).replace(/\p{Cs}$/u, '');
	const space = head.lastIndexOf(' ');
	return (space > 0 ? head.slice(0, space) : head).trimEnd() + '…';
}

/** Text a catalogue sent, which may hold HTML, as one line of plain text; null when nothing is left. */
export function productText(raw: string, max: number = DESCRIPTION_MAX): string | null {
	const text = raw
		.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
		.replace(/<[^>]*>/g, ' ')
		.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, decodeEntity)
		.replace(/[<>]/g, ' ')
		.replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	if (text === '') return null;
	return text.length <= max ? text : shortened(text, max);
}

/** Asks the sources in order; the first hit ends it. */
export async function lookUpProduct(
	sources: readonly ProductSource[],
	code: string
): Promise<ProductLookup> {
	let failed = false;
	for (const source of sources) {
		try {
			const hit = await source(code);
			if (hit !== null) {
				const { source: name, pictures, description } = hit;
				return {
					status: 'found',
					title: suggestedTitle(hit),
					source: name,
					pictures,
					description
				};
			}
		} catch {
			failed = true;
		}
	}
	return { status: failed ? 'unavailable' : 'unknown' };
}
