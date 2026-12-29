import { describe, expect, it } from 'bun:test';
import { imageSize } from './image-size';

describe('imageSize', () => {
	it('skips a fill byte before a JPEG’s frame', () => {
		// SOI, a fill byte, then SOF0: height 2, width 3.
		const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xff, 0xc0, 0, 0x11, 8, 0, 2, 0, 3, 3]);
		expect(imageSize(jpeg, 'image/jpeg')).toEqual({ width: 3, height: 2 });
	});
});
