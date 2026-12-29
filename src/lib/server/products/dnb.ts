import { productText, type ProductHit, type ProductSource } from '../domain/gifts/product-lookup';
import { readCapped } from '../http/read-capped';

// The German National Library as a `ProductSource`: the catalogue record, then the publisher's content text.

const CATALOGUE_TIMEOUT_MS = 4_000;
const BLURB_TIMEOUT_MS = 2_000;
const CATALOGUE_MAX_BYTES = 64 * 1024;
const BLURB_MAX_BYTES = 16 * 1024;

/** The catalogue search for a product code. */
export function dnbUrl(code: string): string {
	return `https://services.dnb.de/sru/dnb?version=1.1&operation=searchRetrieve&query=num%3D${code}&recordSchema=oai_dc&maximumRecords=1`;
}

/** The library's picture of the box. */
export function dnbCoverUrl(code: string): string {
	return `https://portal.dnb.de/opac/mvb/cover?isbn=${code}`;
}

/** The publisher's text about a record. */
export function dnbBlurbUrl(idn: string): string {
	return `https://services.dnb.de/plus/idn/${idn}/blurb/`;
}

/** The text between the first opening tag and the next closing one. */
function between(xml: string, open: string, close: string): string | null {
	const start = xml.indexOf(open);
	if (start < 0) return null;
	const end = xml.indexOf(close, start + open.length);
	return end < 0 ? null : xml.slice(start + open.length, end);
}

function decodeXml(text: string): string {
	return text
		.replaceAll('&lt;', '<')
		.replaceAll('&gt;', '>')
		.replaceAll('&quot;', '"')
		.replaceAll('&apos;', "'")
		.replaceAll('&amp;', '&');
}

/** The hit in a catalogue answer; its description is the subtitle alone. */
export function readDnbAnswer(xml: string, code: string): ProductHit | null {
	const raw = between(xml, '<dc:title>', '</dc:title>');
	if (raw === null) return null;
	const [named = ''] = decodeXml(raw).split(' / ');
	const colon = named.indexOf(' : ');
	const title = (colon < 0 ? named : named.slice(0, colon)).trim();
	if (title === '') return null;
	const subtitle = colon < 0 ? '' : named.slice(colon + 3).trim();
	const publisher = between(xml, '<dc:publisher>', '</dc:publisher>');
	const brand = publisher === null ? '' : (decodeXml(publisher).split(' : ').at(-1) ?? '').trim();
	return {
		title,
		brand: brand || null,
		source: 'dnb',
		pictures: [dnbCoverUrl(code)],
		description: subtitle === '' ? null : productText(subtitle)
	};
}

/** The record's number, only when it has the shape of one: it goes into an address. */
export function readDnbIdn(xml: string): string | null {
	const idn = between(xml, '<dc:identifier xsi:type="dnb:IDN">', '</dc:identifier>')?.trim();
	return idn !== undefined && /^[0-9]{8,11}[0-9X]$/.test(idn) ? idn : null;
}

async function readText(response: Response, maxBytes: number): Promise<string> {
	return new TextDecoder().decode(await readCapped(response, maxBytes));
}

/** What the adapter is built from. */
export interface DnbSourceOptions {
	/** So the request identifies itself. */
	version: string;
	/** Overridable for tests; defaults to the platform's `fetch`. */
	fetch?: typeof globalThis.fetch;
}

/** Looks a code up at the library; a missing content text never fails the lookup. */
export function createDnbSource({
	version,
	fetch = globalThis.fetch
}: DnbSourceOptions): ProductSource {
	const headers = { 'user-agent': `Stella/${version}` };

	async function contentText(idn: string): Promise<string | null> {
		try {
			const answer = await fetch(dnbBlurbUrl(idn), {
				headers,
				redirect: 'manual',
				signal: AbortSignal.timeout(BLURB_TIMEOUT_MS)
			});
			// A record without a content text answers 404 with a page saying so.
			if (!answer.ok) return null;
			const html = await readText(answer, BLURB_MAX_BYTES);
			const cut = html.lastIndexOf('Quelle/Source:');
			return productText(cut >= 0 ? html.slice(0, cut) : html);
		} catch {
			return null;
		}
	}

	return async (code) => {
		const response = await fetch(dnbUrl(code), {
			headers,
			signal: AbortSignal.timeout(CATALOGUE_TIMEOUT_MS)
		});
		if (!response.ok) throw new Error(`dnb answered ${response.status}`);
		const xml = await readText(response, CATALOGUE_MAX_BYTES);
		const hit = readDnbAnswer(xml, code);
		if (hit === null) return null;
		// A subtitle alone, such as "Spiel", is no description.
		const bare = { ...hit, description: null };
		const idn = readDnbIdn(xml);
		if (idn === null) return bare;
		const text = await contentText(idn);
		if (text === null) return bare;
		return {
			...hit,
			description: productText(hit.description === null ? text : `${hit.description} · ${text}`)
		};
	};
}
