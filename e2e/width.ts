import { expect, type Page } from './test';

export const PHONE_SIZES = [
	{ width: 320, height: 640 },
	{ width: 412, height: 915 }
] as const;

export const SCHEMES = ['light', 'dark'] as const;

export async function expectNoSidewaysScroll(page: Page): Promise<void> {
	const read = () =>
		page.evaluate(() => ({
			scrollWidth: document.documentElement.scrollWidth,
			innerWidth: window.innerWidth
		}));
	const { innerWidth } = await read();
	const path = new URL(page.url()).pathname;
	// Polled, so a layout that settles a frame late passes.
	await expect
		.poll(
			async () => {
				const now = await read();
				return now.scrollWidth - now.innerWidth;
			},
			{ message: `scrolls sideways at ${innerWidth} px on ${path}` }
		)
		.toBeLessThanOrEqual(0);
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
