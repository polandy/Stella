import { describe, expect, it } from 'bun:test';
import { sniffImageMime } from '../domain/media/avatars';
import { demoPicture, demoSource } from './demo';

describe('demoSource', () => {
	it.each([
		[
			'4002051741938',
			'Abgestaubt!',
			'Kosmos',
			'Schnelles Kartenspiel für 2 bis 6 Personen ab 7 Jahren.'
		],
		['4005556264469', 'Das verrückte Labyrinth', 'Ravensburger', null]
	])('knows %s', async (code, title, brand, description) => {
		expect(await demoSource(code)).toMatchObject({ title, brand, description, source: 'demo' });
	});

	it.each(['4002051682682', '', 'toString'])('does not know %j', async (code) => {
		expect(await demoSource(code)).toBeNull();
	});
});

describe('demoPicture', () => {
	it.each(['4002051741938', '4005556264469'])('draws a small JPEG for %s', async (code) => {
		const hit = await demoSource(code);
		const jpeg = await demoPicture(hit?.pictures ?? []);
		if (!jpeg) throw new Error('no demo picture');
		expect(sniffImageMime(jpeg)).toBe('image/jpeg');
		expect(jpeg.length).toBeLessThan(3 * 1024);
		expect(await new Bun.Image(jpeg).metadata()).toMatchObject({ width: 96, height: 96 });
	});

	it('has nothing for any other address', async () => {
		expect(await demoPicture(['https://covers.example.test/a.jpg'])).toBeNull();
		expect(await demoPicture([])).toBeNull();
	});
});
