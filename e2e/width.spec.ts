import { expect, test, type Page } from './test';
import { signIn } from './app';
import { atPhoneLooks, expectNoSidewaysScroll } from './width';

// The width helper itself: it has to fail for a page that is too wide, or every spec using it is green for nothing.

const SIDEWAYS = /scrolls sideways at \d+ px on \//;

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

test('a page made too wide fails with the width and the path in the message', async ({ page }) => {
	await page.goto('/');
	await makeTooWide(page);

	await expect(expectNoSidewaysScroll(page)).rejects.toThrow(SIDEWAYS);
});

test('a look that shows a page too wide fails the whole run', async ({ page }) => {
	const run = atPhoneLooks(page, async () => {
		await page.goto('/');
		await makeTooWide(page);
	});

	await expect(run).rejects.toThrow(SIDEWAYS);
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
