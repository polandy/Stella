import { describe, expect, it } from 'bun:test';
import {
	DESCRIPTION_MAX,
	lookUpProduct,
	productText,
	suggestedTitle,
	type ProductHit,
	type ProductSource
} from './product-lookup';

const CODE = '4002051741938';
const PICTURES = ['https://example.org/a.jpg'];
const HIT: ProductHit = {
	title: 'Abgestaubt!',
	brand: 'Kosmos',
	source: 'dnb',
	pictures: PICTURES,
	description: 'Ein Kartenspiel.'
};
const FOUND = {
	status: 'found',
	title: 'Abgestaubt! (Kosmos)',
	source: 'dnb',
	pictures: PICTURES,
	description: 'Ein Kartenspiel.'
} as const;

const knows =
	(hit: ProductHit): ProductSource =>
	async () =>
		hit;
const unknown: ProductSource = async () => null;
const down: ProductSource = async () => {
	throw new Error('down');
};

/** A source that knows nothing and records what it was asked. */
function recording() {
	const asked: string[] = [];
	const source: ProductSource = async (code) => {
		asked.push(code);
		return null;
	};
	return { source, asked };
}

describe('suggestedTitle', () => {
	it.each([
		['Abgestaubt!', 'Kosmos', 'Abgestaubt! (Kosmos)'],
		[
			'Ravensburger Das Verrückte Labyrinth',
			'Ravensburger',
			'Ravensburger Das Verrückte Labyrinth'
		],
		['LEGO Technic Bugatti Bolide Set 42151', 'lego', 'LEGO Technic Bugatti Bolide Set 42151'],
		['  Catan ', null, 'Catan'],
		['Catan', '  ', 'Catan']
	])('names %p by %p as %p', (title, brand, expected) => {
		expect(suggestedTitle({ title, brand })).toBe(expected);
	});
});

describe('productText', () => {
	it.each([
		[
			'<p>Für 2&ndash;6 Spieler &amp; Familien.<br/>Ab 7 Jahren.</p>',
			'Für 2–6 Spieler & Familien. Ab 7 Jahren.'
		],
		['<script>alert(1)</script>Karten<b>spiel</b>', 'Karten spiel'],
		['  \n ', null],
		['<br>', null],
		['', null],
		['a &lt;b&gt; c', 'a b c'],
		['&amp;lt;b&amp;gt;', '&lt;b&gt;'],
		['&#228;&#xe4;&auml; &bogus; &#0;x', 'äää x'],
		['Tom & Jerry &copy; 2020', 'Tom & Jerry 2020'],
		['Kar\u{200b}ten\u{202e} Spiel', 'Kar ten Spiel'],
		['Zeile eins\nZeile zwei\t\tEnde', 'Zeile eins Zeile zwei Ende']
	])('reads %p as %p', (raw, expected) => {
		expect(productText(raw)).toBe(expected);
	});

	it('cuts a long text at a sentence end', () => {
		expect(productText('Ein Spiel. '.repeat(60))).toBe('Ein Spiel. '.repeat(54).trimEnd());
	});

	it('cuts a text without sentences at a word', () => {
		expect(productText('wort '.repeat(200))).toBe('wort '.repeat(119).trimEnd() + '…');
	});

	it('cuts a single long word', () => {
		expect(productText('x'.repeat(700))).toBe('x'.repeat(599) + '…');
	});

	it('never cuts a character in half', () => {
		expect(productText('x'.repeat(598) + '😀'.repeat(5))).toBe('x'.repeat(598) + '…');
	});

	it('leaves out what a style block holds', () => {
		expect(productText('<style>p { color: red }</style>Karten')).toBe('Karten');
	});

	it('drops a reference to half a character', () => {
		expect(productText('a&#xD800;b')).toBe('a b');
	});

	it('takes no sentence end from the first half', () => {
		expect(productText('Ja. ' + 'x'.repeat(700))).toBe('Ja.…');
	});

	it.each([
		['a&#x110000;b', 'a b'],
		['a&constructor;b', 'a b'],
		['&#X41;', 'A'],
		['<script>a</script>Karten<script>b</script>', 'Karten'],
		['<SCRIPT>x</SCRIPT>Karten', 'Karten'],
		['a' + String.fromCharCode(0xd800), 'a']
	])('cleans %p to %p', (raw, expected) => {
		expect(productText(raw)).toBe(expected);
	});

	it('never exceeds the limit for a sentence ending right after it', () => {
		expect(productText('x'.repeat(600) + '. a')).toBe('x'.repeat(599) + '…');
	});

	it.each(['!', '?', '…'])('cuts after a sentence ending in %p', (mark) => {
		expect(productText('Sieben' + mark + ' Zwei drei', 12)).toBe('Sieben' + mark);
	});

	it('takes no decimal point for a sentence end', () => {
		expect(productText('Es ist 2.5 Meter lang', 12)).toBe('Es ist 2.5…');
	});

	it('drops a script block that holds a smaller-than sign', () => {
		expect(productText('<script>if (a<b) x()</script>Karten')).toBe('Karten');
	});

	it('builds no character from two halves', () => {
		expect(productText('a&#55357;&#56832;b')).toBe('a b');
	});

	it.each([
		['Abcde. ghij klmn', 'Abcde.'],
		['Abcd. fghij klmn', 'Abcd.…']
	])('cuts %p at the middle boundary to %p', (raw, expected) => {
		expect(productText(raw, 12)).toBe(expected);
	});

	it('takes a shorter limit', () => {
		expect(productText('Eins. Zwei. Drei.', 12)).toBe('Eins. Zwei.');
	});

	it('allows 600 characters unless told otherwise', () => {
		expect(DESCRIPTION_MAX).toBe(600);
		expect(productText('x'.repeat(600))).toBe('x'.repeat(600));
	});
});

describe('lookUpProduct', () => {
	it('stops at the first source that knows the code', async () => {
		const later = recording();
		expect(await lookUpProduct([knows(HIT), later.source], CODE)).toEqual(FOUND);
		expect(later.asked).toEqual([]);
	});

	it('asks the next source when one does not know the code', async () => {
		const uno: ProductHit = {
			title: 'Mattel Games Uno',
			brand: 'Mattel',
			source: 'upcitemdb',
			pictures: [],
			description: null
		};
		expect(await lookUpProduct([unknown, knows(uno)], CODE)).toEqual({
			status: 'found',
			title: 'Mattel Games Uno',
			source: 'upcitemdb',
			pictures: [],
			description: null
		});
	});

	it('is unknown when no source knows the code', async () => {
		expect(await lookUpProduct([unknown, unknown], CODE)).toEqual({ status: 'unknown' });
	});

	it('asks the next source when one cannot be reached', async () => {
		expect(await lookUpProduct([down, knows(HIT)], CODE)).toEqual(FOUND);
	});

	it.each([
		['the first', [down, unknown]],
		['the last', [unknown, down]]
	])('is unavailable when %s source is down and none knows the code', async (_, sources) => {
		expect(await lookUpProduct(sources, CODE)).toEqual({ status: 'unavailable' });
	});

	it('is unknown without any source', async () => {
		expect(await lookUpProduct([], CODE)).toEqual({ status: 'unknown' });
	});

	it('hands each source the code', async () => {
		const only = recording();
		await lookUpProduct([only.source], CODE);
		expect(only.asked).toEqual([CODE]);
	});
});
