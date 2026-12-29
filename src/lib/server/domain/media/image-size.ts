import type { ImageMime } from './avatars';

const u16be = (b: Uint8Array, at: number) => (b[at]! << 8) | b[at + 1]!;
const u32be = (b: Uint8Array, at: number) => u16be(b, at) * 65536 + u16be(b, at + 2);

/** Start-of-frame markers, the ones that carry a JPEG's size (not DHT, JPG or DAC). */
const isStartOfFrame = (marker: number) =>
	marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

/** A JPEG's or PNG's size from its header; null for anything else or a header that does not read. */
export function imageSize(
	bytes: Uint8Array,
	mime: ImageMime
): { width: number; height: number } | null {
	if (mime === 'image/png') {
		// The signature, then IHDR's length and name, then width and height.
		if (bytes.length < 24) return null;
		return { width: u32be(bytes, 16), height: u32be(bytes, 20) };
	}
	if (mime !== 'image/jpeg') return null;
	let at = 2;
	while (at + 9 <= bytes.length) {
		if (bytes[at] !== 0xff) return null;
		const marker = bytes[at + 1]!;
		if (marker === 0xff) {
			at += 1; // fill byte
			continue;
		}
		if (isStartOfFrame(marker)) {
			return { width: u16be(bytes, at + 7), height: u16be(bytes, at + 5) };
		}
		at += 2 + u16be(bytes, at + 2);
	}
	return null;
}
