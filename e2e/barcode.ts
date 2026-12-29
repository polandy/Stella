import type { Page } from './test';

// Barcodes drawn by the test, for the scan sheet (docs/dev/02 §2.25.17).

/** The bars of an EAN-13 as ones and zeros. */
export function barsOf(code: string): string {
	const left = '0001101 0011001 0010011 0111101 0100011 0110001 0101111 0111011 0110111 0001011';
	const odd = left.split(' ');
	const right = odd.map((bits) => bits.replace(/./g, (bit) => (bit === '0' ? '1' : '0')));
	const even = right.map((bits) => [...bits].reverse().join(''));
	const parity = 'LLLLLL LLGLGG LLGGLG LLGGGL LGLLGG LGGLLG LGGGLL LGLGLG LGLGGL LGGLGL'.split(' ');
	const digits = [...code].map(Number);
	const first = digits
		.slice(1, 7)
		.map((digit, at) => (parity[digits[0]!]![at] === 'L' ? odd : even)[digit]);
	const second = digits.slice(7).map((digit) => right[digit]);
	return `101${first.join('')}01010${second.join('')}101`;
}

/** A photo of a box, with a barcode on it or without. */
export async function photoOf(page: Page, bars: string) {
	const url = await page.evaluate((drawn) => {
		const canvas = document.createElement('canvas');
		canvas.width = 800;
		canvas.height = 600;
		const context = canvas.getContext('2d')!;
		context.fillStyle = 'white';
		context.fillRect(0, 0, 800, 600);
		context.fillStyle = 'black';
		[...drawn].forEach((bar, at) => {
			if (bar === '1') context.fillRect(200 + at * 4, 200, 4, 160);
		});
		return canvas.toDataURL('image/webp');
	}, bars);
	return {
		name: 'box.webp',
		mimeType: 'image/webp',
		buffer: Buffer.from(url.split(',')[1]!, 'base64')
	};
}
