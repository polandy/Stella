import { describe, expect, test } from 'bun:test';
import { readCaptureDate } from './process-image';

// Only the wiring: reads the file head and drops a date `isPlausibleTakenAt` refuses, so an upload never fails over it.

const fixture = async (name: string) =>
	new Blob([await Bun.file(new URL(`./fixtures/${name}`, import.meta.url)).arrayBuffer()]);

describe('readCaptureDate', () => {
	test('reads the capture date out of a camera file', async () => {
		expect(await readCaptureDate(await fixture('camera.jpg'))).toBe('2019-05-03T00:30:15+02:00');
	});

	test('a file with no EXIF has no capture date', async () => {
		expect(await readCaptureDate(await fixture('no-exif.jpg'))).toBeNull();
	});
});
