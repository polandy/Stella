import { expect, test, type Page } from './test';
import { appReady } from './app';

// The shell after an on-screen keyboard (docs/dev/05 §5.4). Playwright has no such keyboard: the
// document is given room to scroll and the visual viewport is told its height, as iPadOS does.

const WINDOW = { width: 744, height: 1016 };
const KEYBOARD = 456;

test.use({ viewport: WINDOW, hasTouch: true });

/** Room for the document to scroll, as iPadOS makes while its keyboard is up. */
async function makeRoom(page: Page): Promise<void> {
	const height = WINDOW.height + KEYBOARD;
	await page.addStyleTag({ content: `body { min-height: ${height}px !important; }` });
	// WebKit applies a new stylesheet a frame late.
	await expect
		.poll(() => page.evaluate(() => document.documentElement.scrollHeight))
		.toBeGreaterThanOrEqual(height);
}

/** Scrolls the document, sets the height of the visual viewport, tells the page, and reads where the shell stands. */
const shellAfter = (page: Page, keyboard: number, scrollTo?: number) =>
	page.evaluate(
		({ keyboard, scrollTo }) => {
			const view = window.visualViewport!;
			const height = window.innerHeight - keyboard;
			Object.defineProperty(view, 'height', { configurable: true, get: () => height });
			if (scrollTo !== undefined) window.scrollTo(0, scrollTo);
			view.dispatchEvent(new Event('resize'));
			const shell = document.querySelector('[data-testid="shell"]')!;
			const { top, bottom } = shell.getBoundingClientRect();
			return { top, bottom, scrolled: window.scrollY };
		},
		{ keyboard, scrollTo }
	);

const upright = { top: 0, bottom: WINDOW.height, scrolled: 0 };

/** A person's page whose document can scroll. */
async function openPerson(page: Page): Promise<void> {
	await page.goto('/contacts/demo-c-markus');
	await appReady(page);
	await makeRoom(page);
}

test('the shell fills the window again once the keyboard is gone', async ({ page }) => {
	await openPerson(page);
	expect(await shellAfter(page, 0, KEYBOARD)).toEqual(upright);
});

test('it stays where the keyboard moved it while a field is written in', async ({ page }) => {
	await openPerson(page);
	await page.evaluate(() => {
		const field = document.createElement('input');
		document.getElementById('content')!.append(field);
		field.focus({ preventScroll: true });
	});
	expect(await shellAfter(page, KEYBOARD, KEYBOARD)).toEqual({
		top: -KEYBOARD,
		bottom: WINDOW.height - KEYBOARD,
		scrolled: KEYBOARD
	});

	// The key that hides the keyboard leaves the cursor in the field.
	expect(await shellAfter(page, 0)).toEqual(upright);
});

test('a field that goes away with the keyboard up leaves no blank foot', async ({ page }) => {
	await openPerson(page);
	await page.evaluate(() => {
		const field = document.createElement('input');
		field.id = 'going';
		document.getElementById('content')!.append(field);
		field.focus({ preventScroll: true });
	});
	expect((await shellAfter(page, KEYBOARD, KEYBOARD)).scrolled).toBe(KEYBOARD);
	await page.evaluate(() => document.getElementById('going')!.remove());
	// The view is still small: that nothing is written in any more has to be enough.
	expect(await shellAfter(page, KEYBOARD)).toEqual(upright);
});

test('a shell still as short as the keyboard made it gets the window’s height', async ({
	page
}) => {
	await page.goto('/contacts/demo-c-markus');
	await appReady(page);
	const shellHeight = () =>
		page.getByTestId('shell').evaluate((shell) => shell.getBoundingClientRect().height);
	// Stands in for a `100dvh` the browser has not brought back.
	const short = WINDOW.height - KEYBOARD;
	const stale = await page.addStyleTag({
		content: `body { min-height: ${short}px !important; }
			[data-testid="shell"] { height: max(${short}px, var(--shell-height, 0px)) !important; }`
	});
	await expect.poll(shellHeight).toBe(short);
	await shellAfter(page, 0);
	await expect.poll(shellHeight).toBe(WINDOW.height);

	// The shell's own rule reads the same property.
	await stale.evaluate((tag) => (tag as Element).remove());
	await page
		.getByTestId('shell')
		.evaluate((shell) => shell.style.setProperty('--shell-height', '1200px'));
	await expect.poll(shellHeight).toBe(1200);
});

test.describe('outside the shell', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('the sign-in page keeps its place', async ({ page }) => {
		await page.goto('/login');
		await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
		// SvelteKit adds it once mounted: a watcher attached to this page would be listening by now.
		await expect(page.locator('#svelte-announcer')).toBeAttached();
		await makeRoom(page);
		const scrolled = await page.evaluate((to) => {
			window.scrollTo(0, to);
			window.visualViewport!.dispatchEvent(new Event('resize'));
			window.dispatchEvent(new Event('scroll'));
			return window.scrollY;
		}, KEYBOARD);
		expect(scrolled).toBe(KEYBOARD);
	});
});
