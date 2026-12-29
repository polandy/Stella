import { describe, expect, it, spyOn } from 'bun:test';
import {
	createDnbSource,
	dnbBlurbUrl,
	dnbCoverUrl,
	dnbUrl,
	readDnbAnswer,
	readDnbIdn
} from './dnb';

// Answers recorded 2026-12-28, shortened; the content text is written for this test.
const recorded =
	'<?xml version="1.0" encoding="UTF-8"?><searchRetrieveResponse xmlns="http://www.loc.gov/zing/srw/"><version>1.1</version><numberOfRecords>1</numberOfRecords><records><record><recordSchema>oai_dc</recordSchema><recordPacking>xml</recordPacking><recordData><dc xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>Abgestaubt! : Spiel / Reiner Knizia</dc:title><dc:creator>Knizia, Reiner [Verfasser]</dc:creator><dc:publisher>Stuttgart : Kosmos</dc:publisher><dc:date>2025</dc:date><dc:language>ger</dc:language><dc:identifier xsi:type="dnb:IDN">1345329210</dc:identifier></dc></recordData><recordPosition>1</recordPosition></record></records></searchRetrieveResponse>';
const unknown =
	'<?xml version="1.0" encoding="UTF-8"?><searchRetrieveResponse xmlns="http://www.loc.gov/zing/srw/"><version>1.1</version><numberOfRecords>0</numberOfRecords></searchRetrieveResponse>';
const blurb =
	'<html><head><link href="/favicon.ico" rel="icon" type="image/x-icon"/></head><body><div style="font-size:14px; font-family: Georgia">Turbulentes Kartenspiel für 2–6 Personen ab 7 Jahren. <br/>Schnelle Runden, einfache Regeln.<br/><br/>Quelle/Source: buchhandel.de</div></body></html>';

const C = '4002051741938';
const COVER = ['https://portal.dnb.de/opac/mvb/cover?isbn=4002051741938'];
const BLURB_URL = 'https://services.dnb.de/plus/idn/1345329210/blurb/';
const BARE = {
	title: 'Abgestaubt!',
	brand: 'Kosmos',
	source: 'dnb',
	pictures: COVER,
	description: null
} as const;

/** Answers by address and records how each call was made. */
function stubFetch(answer: (url: string) => Response) {
	const calls: Array<{
		url: string;
		headers: Headers;
		redirect: RequestInit['redirect'];
		signal: RequestInit['signal'];
	}> = [];
	const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
		calls.push({
			url: String(input),
			headers: new Headers(init?.headers),
			redirect: init?.redirect,
			signal: init?.signal
		});
		return answer(String(input));
	}) as typeof globalThis.fetch;
	return { fetch, calls };
}

const idnElement = (idn: string) => '<dc:identifier xsi:type="dnb:IDN">' + idn + '</dc:identifier>';

const lookUp = (fetch: typeof globalThis.fetch) => createDnbSource({ version: '0.1.37', fetch })(C);

describe('the library addresses', () => {
	it('asks the catalogue for the number', () => {
		expect(dnbUrl(C)).toBe(
			'https://services.dnb.de/sru/dnb?version=1.1&operation=searchRetrieve&query=num%3D4002051741938&recordSchema=oai_dc&maximumRecords=1'
		);
	});

	it('names the cover and the content text', () => {
		expect(dnbCoverUrl(C)).toBe('https://portal.dnb.de/opac/mvb/cover?isbn=4002051741938');
		expect(dnbBlurbUrl('1345329210')).toBe(BLURB_URL);
	});
});

describe('readDnbAnswer', () => {
	it('reads title, publisher and subtitle', () => {
		expect(readDnbAnswer(recorded, C)).toEqual({ ...BARE, description: 'Spiel' });
	});

	it('finds nothing in an answer without a record', () => {
		expect(readDnbAnswer(unknown, C)).toBeNull();
	});

	it.each([
		[
			'<dc:title>CATAN - Das Spiel : Für 3 - 4 Spieler ab 10 Jahren / Klaus Teuber</dc:title>',
			{ title: 'CATAN - Das Spiel', brand: null, description: 'Für 3 - 4 Spieler ab 10 Jahren' }
		],
		[
			'<dc:title>Max &amp; Moritz / Wilhelm Busch</dc:title><dc:publisher>Esslingen : Esslinger</dc:publisher>',
			{ title: 'Max & Moritz', brand: 'Esslinger', description: null }
		],
		[
			'<dc:title>Dino : Ab 5 &lt;b&gt;Jahren&lt;/b&gt; / X</dc:title>',
			{ title: 'Dino', brand: null, description: 'Ab 5 Jahren' }
		]
	])('reads %p', (answer, expected) => {
		expect(readDnbAnswer(answer, C)).toEqual({ ...expected, source: 'dnb', pictures: COVER });
	});

	it.each([
		['<dc:title>AC/DC : Live / X</dc:title>', 'AC/DC', null],
		['<dc:title>&quot;Uno&quot; &apos;Junior&apos;</dc:title>', '"Uno" \'Junior\'', null],
		[
			'<dc:title>Kochen</dc:title><dc:publisher>München : Gräfe &amp; Unzer</dc:publisher>',
			'Kochen',
			'Gräfe & Unzer'
		],
		['<dc:title>Kochen</dc:title><dc:publisher>A : B : C</dc:publisher>', 'Kochen', 'C'],
		[
			'<dc:title> Kochen  : Gut </dc:title><dc:publisher>Bern :  Hep </dc:publisher>',
			'Kochen',
			'Hep'
		]
	])('takes title and publisher from %p', (answer, title, brand) => {
		expect(readDnbAnswer(answer, C)).toMatchObject({ title, brand });
	});

	it('finds nothing without a title', () => {
		expect(readDnbAnswer('<dc:title> / Nobody</dc:title>', C)).toBeNull();
	});
});

describe('readDnbIdn', () => {
	it.each([
		[recorded, '1345329210'],
		[unknown, null],
		[idnElement('120240295X'), '120240295X'],
		[idnElement(' 1345329210 '), '1345329210'],
		[idnElement('../../x'), null],
		[idnElement('12'), null],
		[idnElement('../../123456789'), null],
		[idnElement('123456789/../x'), null],
		[idnElement('12345678'), null],
		[idnElement('123456789'), '123456789'],
		[idnElement('123456789012'), '123456789012'],
		[idnElement('1234567890123'), null]
	])('reads the record number from %p', (answer, expected) => {
		expect(readDnbIdn(answer)).toBe(expected);
	});
});

describe('createDnbSource', () => {
	it('adds the content text to the subtitle, naming itself in both calls', async () => {
		const { fetch, calls } = stubFetch((url) => new Response(url === BLURB_URL ? blurb : recorded));

		expect(await lookUp(fetch)).toEqual({
			...BARE,
			description:
				'Spiel · Turbulentes Kartenspiel für 2–6 Personen ab 7 Jahren. Schnelle Runden, einfache Regeln.'
		});
		expect(calls.map((call) => call.url)).toEqual([dnbUrl(C), BLURB_URL]);
		expect(calls[1]?.redirect).toBe('manual');
		for (const call of calls) {
			expect(call.headers.get('user-agent')).toBe('Stella/0.1.37');
			expect([...call.headers.keys()]).toEqual(['user-agent']);
			expect(call.signal).toBeInstanceOf(AbortSignal);
		}
	});

	it('keeps the hit without a description when there is no content text', async () => {
		const { fetch, calls } = stubFetch((url) =>
			url === BLURB_URL ? new Response('', { status: 404 }) : new Response(recorded)
		);

		expect(await lookUp(fetch)).toEqual(BARE);
		expect(calls).toHaveLength(2);
	});

	it('keeps the hit when the content text cannot be reached', async () => {
		const { fetch } = stubFetch((url) => {
			if (url === BLURB_URL) throw new Error('down');
			return new Response(recorded);
		});

		expect(await lookUp(fetch)).toEqual(BARE);
	});

	it('asks for no content text without a record number', async () => {
		const { fetch, calls } = stubFetch(
			() => new Response(recorded.replace(idnElement('1345329210'), ''))
		);

		expect(await lookUp(fetch)).toEqual(BARE);
		expect(calls).toHaveLength(1);
	});

	it('asks for no content text for an unknown code', async () => {
		const { fetch, calls } = stubFetch(() => new Response(unknown));

		expect(await lookUp(fetch)).toBeNull();
		expect(calls).toHaveLength(1);
	});

	it('joins nothing to the content text without a subtitle', async () => {
		const { fetch } = stubFetch(
			(url) => new Response(url === BLURB_URL ? blurb : recorded.replace(' : Spiel', ''))
		);

		expect(await lookUp(fetch)).toEqual({
			...BARE,
			description:
				'Turbulentes Kartenspiel für 2–6 Personen ab 7 Jahren. Schnelle Runden, einfache Regeln.'
		});
	});

	it('keeps all of a content text that names no source', async () => {
		const { fetch } = stubFetch(
			(url) => new Response(url === BLURB_URL ? '<div>Ein Kartenspiel</div>' : recorded)
		);

		expect(await lookUp(fetch)).toEqual({ ...BARE, description: 'Spiel · Ein Kartenspiel' });
	});

	it('never takes the page saying there is no text for one', async () => {
		const { fetch } = stubFetch((url) =>
			url === BLURB_URL
				? new Response('<p>Kein Text vorhanden</p>', { status: 404 })
				: new Response(recorded)
		);

		expect(await lookUp(fetch)).toEqual(BARE);
	});

	it('keeps subtitle and content text together within the limit', async () => {
		const { fetch } = stubFetch(
			(url) => new Response(url === BLURB_URL ? 'x'.repeat(600) : recorded)
		);

		expect(await lookUp(fetch)).toEqual({ ...BARE, description: 'Spiel ·…' });
	});

	it('cuts the content text at its last source line only', async () => {
		const page = '<div>Siehe Quelle/Source: im Heft. Quelle/Source: buchhandel.de</div>';
		const { fetch } = stubFetch((url) => new Response(url === BLURB_URL ? page : recorded));

		expect(await lookUp(fetch)).toEqual({
			...BARE,
			description: 'Spiel · Siehe Quelle/Source: im Heft.'
		});
	});

	it('refuses a catalogue answer over 64 kB', async () => {
		const { fetch } = stubFetch(() => new Response(recorded + ' '.repeat(64 * 1024)));

		await expect(lookUp(fetch)).rejects.toThrow('more than');
	});

	it('leaves out a content text over 16 kB', async () => {
		const { fetch } = stubFetch(
			(url) => new Response(url === BLURB_URL ? 'x'.repeat(16 * 1024 + 1) : recorded)
		);

		expect(await lookUp(fetch)).toEqual(BARE);
	});

	it('waits 4 seconds for the catalogue and 2 for the content text', async () => {
		const timeout = spyOn(AbortSignal, 'timeout');
		try {
			await lookUp(stubFetch((url) => new Response(url === BLURB_URL ? blurb : recorded)).fetch);

			expect(timeout.mock.calls).toEqual([[4_000], [2_000]]);
		} finally {
			timeout.mockRestore();
		}
	});

	it('takes answers of exactly 64 kB and 16 kB', async () => {
		const sized = (text: string, bytes: number) =>
			text + ' '.repeat(bytes - new TextEncoder().encode(text).length);
		const { fetch } = stubFetch(
			(url) =>
				new Response(url === BLURB_URL ? sized('Kurz', 16 * 1024) : sized(recorded, 64 * 1024))
		);

		expect(await lookUp(fetch)).toEqual({ ...BARE, description: 'Spiel · Kurz' });
	});

	it('rejects when the catalogue fails', async () => {
		const { fetch } = stubFetch(() => new Response('', { status: 500 }));

		await expect(lookUp(fetch)).rejects.toThrow('dnb answered 500');
	});
});
