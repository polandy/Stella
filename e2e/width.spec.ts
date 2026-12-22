import { expect, test, type Page } from './test';
import { signIn } from './app';
import { atPhoneLooks, expectNoSidewaysScroll, PHONE_SIZES } from './width';

// The width helper (docs/dev/08 §8.4.2): it must fail for a too-wide page, or every spec using it is green for nothing.

/** The whole message line, so a wrong width or a longer path fails. */
const sideways = (width: number, path: string) =>
	new RegExp(`scrolls sideways at ${width} px on ${path}\\n`);

const makeTooWide = (page: Page) =>
	page.addStyleTag({
		content: 'body::after{content:"";display:block;width:200vw;height:1px}'
	});

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('a page that fits passes at all four looks', async ({ page }) => {
	await atPhoneLooks(page, async () => {
		await page.goto('/');
	});
});

async function expectTooWideRejected(page: Page): Promise<void> {
	const { width } = PHONE_SIZES[1];
	await page.setViewportSize(PHONE_SIZES[1]);
	await page.goto('/settings');
	await makeTooWide(page);

	await expect(expectNoSidewaysScroll(page)).rejects.toThrow(sideways(width, '/settings'));
}

test('a page made too wide fails with the width and the path in the message', async ({ page }) => {
	await expectTooWideRejected(page);
});

// A mobile browser zooms out to fit, so its window grows with the page.
test.describe('with mobile emulation', () => {
	test.use({ isMobile: true, hasTouch: true });

	test('a page made too wide fails there too', async ({ page }) => {
		await expectTooWideRejected(page);
	});
});

test('a look that shows a page too wide fails the whole run', async ({ page }) => {
	const run = atPhoneLooks(page, async () => {
		await page.goto('/');
		await makeTooWide(page);
	});

	await expect(run).rejects.toThrow(sideways(PHONE_SIZES[0].width, '/'));
});

test('the four looks come in the fixed order', async ({ page }) => {
	const named: string[] = [];
	const applied: string[] = [];

	await atPhoneLooks(page, async ({ width, scheme }) => {
		named.push(`${width} ${scheme}`);
		// What the browser really shows, so a label without the switch behind it fails.
		applied.push(
			await page.evaluate(
				() =>
					`${window.innerWidth} ${matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'}`
			)
		);
	});

	const looks = ['320 light', '320 dark', '412 light', '412 dark'];
	expect(named).toEqual(looks);
	expect(applied).toEqual(looks);
});
