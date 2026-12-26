import { expect, type Page } from './test';

export const PHONE_SIZES = [
	{ width: 320, height: 640 },
	{ width: 412, height: 915 }
] as const;

/** Two phones and a tablet no page may scroll sideways on. */
export const FITTED_SIZES = [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
] as const;

export const SCHEMES = ['light', 'dark'] as const;

export async function expectNoSidewaysScroll(page: Page): Promise<void> {
	// Not innerWidth: a mobile browser zooms out, so that grows with the overflow.
	const read = () =>
		page.evaluate(() => ({
			scrollWidth: document.documentElement.scrollWidth,
			clientWidth: document.documentElement.clientWidth
		}));
	const { clientWidth } = await read();
	const path = new URL(page.url()).pathname;
	// Polled, so a layout that settles a frame late passes.
	await expect
		.poll(
			async () => {
				const now = await read();
				return now.scrollWidth - now.clientWidth;
			},
			{ message: `scrolls sideways at ${clientWidth} px on ${path}` }
		)
		.toBeLessThanOrEqual(0);
}

/** A map redraws a beat after its box changes, and says at which width (docs/dev/08 §8.2). */
async function mapsRedrawn(page: Page): Promise<void> {
	for (const map of await page.locator('[data-canvas-width]:visible').all()) {
		const width = await map.evaluate((el) => String(el.clientWidth));
		await expect(map).toHaveAttribute('data-canvas-width', width);
	}
}

/** Nothing scrolls sideways and nothing reaches past the viewport. */
export async function expectFitsWidth(page: Page): Promise<void> {
	await mapsRedrawn(page);
	await expectNoSidewaysScroll(page);
	const past = await page.evaluate(() => {
		const width = document.documentElement.clientWidth;
		return [...document.body.querySelectorAll('*')]
			.filter((el) => el.checkVisibility() && el.getBoundingClientRect().right > width + 1)
			.map((el) => `${el.tagName} ${el.getAttribute('class') ?? ''}`);
	});
	expect(past).toEqual([]);
}

/** Shows the page at each phone size in each colour scheme and checks its width there. */
export async function atPhoneLooks(
	page: Page,
	shown: (look: { width: number; scheme: (typeof SCHEMES)[number] }) => Promise<void>
): Promise<void> {
	for (const size of PHONE_SIZES) {
		for (const scheme of SCHEMES) {
			await page.setViewportSize(size);
			await page.emulateMedia({ colorScheme: scheme });
			await shown({ width: size.width, scheme });
			await expectNoSidewaysScroll(page);
		}
	}
}
