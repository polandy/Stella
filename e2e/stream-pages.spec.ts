import { expect, test, type Page } from './test';
import { appReady, signIn } from './app';
import { expectFitsWidth, FITTED_SIZES } from './width';

// Home's stream loads older pages on scroll (docs/dev/02 §2.22.2); under this chip nothing folds, and the demo alone holds more than one page of 40 rows.

const PAGE_SIZE = 40;
const UNFOLDED = '/?kind=relationship';

/** How far the shell's scroller stands; the document itself never scrolls. */
const contentTop = (page: Page) =>
	page.locator('#content').evaluate((content) => content.scrollTop);

test.beforeEach(async ({ page }) => {
	await signIn(page);
	await page.goto(UNFOLDED);
	await appReady(page);
});

test('loads the next page when the foot of the stream comes into view', async ({ page }) => {
	const rows = page.getByTestId('stream').locator('article');
	await expect(rows).toHaveCount(PAGE_SIZE);

	await page.getByTestId('stream-foot').scrollIntoViewIfNeeded();

	await expect(page.getByTestId('stream-foot')).toHaveAttribute('data-pages', '2');
	await expect(page).toHaveURL(/[?&]pages=2\b/);
	await expect.poll(() => rows.count()).toBeGreaterThan(PAGE_SIZE);
});

test('Show older loads the next page by keyboard', async ({ page }) => {
	// Hydrated by the set-up, so Enter cannot fall through to the plain link.
	const foot = page.getByTestId('stream-foot');
	await expect(foot).toHaveAttribute('data-pages', '1');
	await expect(foot).toHaveAttribute('data-loading', 'false');
	const more = page.getByRole('link', { name: 'Show older' });
	// Scrolling the link into view would load the page before Enter does.
	await more.evaluate((link) => (link as HTMLElement).focus({ preventScroll: true }));
	await expect(foot).toHaveAttribute('data-pages', '1');

	// Hold the next page's data, so the load is under way while it is asserted.
	let release!: () => void;
	const released = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/__data.json*', async (route) => {
		await released;
		await route.continue();
	});
	await page.keyboard.press('Enter');

	await expect(foot).toHaveAttribute('data-loading', 'true');
	release();
	await expect(foot).toHaveAttribute('data-pages', '2');
	await expect(foot).toHaveAttribute('data-loading', 'false');
	await expect(page).toHaveURL(/[?&]pages=2\b/);
	await expect
		.poll(() => page.getByTestId('stream').locator('article').count())
		.toBeGreaterThan(PAGE_SIZE);
});

test('back from a row on the second page returns to the same rows and place', async ({ page }) => {
	await page.goto(`${UNFOLDED}&pages=2`);
	// A person link past the first page, not the row's cover link, whose middle a mention may sit over.
	const personLink = page.locator('a[href^="/contacts/"]:not(.moment-open)');
	const row = page
		.getByTestId('stream')
		.locator('article')
		.filter({ has: personLink })
		.nth(PAGE_SIZE);
	const link = row.locator(personLink).first();
	await link.scrollIntoViewIfNeeded();
	const scrolled = await contentTop(page);
	expect(scrolled).toBeGreaterThan(0);
	const address = page.url();

	await link.click();
	await expect(page).not.toHaveURL(/pages=/);
	await page.goBack();

	await expect(page).toHaveURL(address);
	await expect(row).toBeVisible();
	await expect.poll(() => contentTop(page)).toBe(scrolled);
});

test('a page loading by itself never takes the reader back from where they were going', async ({
	page
}) => {
	// Hold People's data, so the reader's navigation is under way when the foot comes into view.
	let asked!: () => void;
	const askedFor = new Promise<void>((resolve) => (asked = resolve));
	let release!: () => void;
	const released = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/contacts/__data.json*', async (route) => {
		asked();
		await released;
		await route.continue();
	});
	await page.getByRole('link', { name: 'People' }).first().click();
	await askedFor;

	// An observer made after the foot's own is told in the same task, after it has acted.
	await page.getByTestId('stream-foot').evaluate(
		(foot) =>
			new Promise<void>((seen) => {
				const observer = new IntersectionObserver(([entry]) => {
					if (!entry?.isIntersecting) return;
					observer.disconnect();
					seen();
				});
				observer.observe(foot);
				foot.scrollIntoView();
			})
	);
	release();

	await expect(page.getByRole('heading', { name: 'People' })).toBeVisible();
	await expect(page).toHaveURL(/\/contacts$/);
});

test.describe('on a phone', () => {
	test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

	test('a page that lands late leaves the open write sheet and its text', async ({ page }) => {
		const rows = page.getByTestId('stream').locator('article');
		const foot = page.getByTestId('stream-foot');
		const sheet = page.getByTestId('compose-sheet');
		const field = page.getByLabel('What happened?');
		let release!: () => void;
		const released = new Promise<void>((resolve) => (release = resolve));
		await page.route('**/__data.json*', async (route) => {
			await released;
			await route.continue();
		});
		await foot.scrollIntoViewIfNeeded();
		await expect(foot).toHaveAttribute('data-loading', 'true');
		await page.locator('nav').getByRole('link', { name: 'Write a moment' }).click();
		await field.fill('Typed while loading');

		release();
		await expect(foot).toHaveAttribute('data-loading', 'false');
		await expect(foot).toHaveAttribute('data-pages', '2');
		await expect(sheet).toBeVisible();
		await expect(field).toHaveValue('Typed while loading');
		await expect(page).toHaveURL(/[?&]pages=2&compose\b/);
		for (const size of FITTED_SIZES.slice(0, 2)) {
			await page.setViewportSize(size);
			await expectFitsWidth(page);
		}

		// Closing goes back to where the sheet was opened from.
		await page.keyboard.press('Escape');
		await expect(sheet).toHaveCount(0);
		await expect.poll(() => rows.count()).toBeGreaterThan(0);
		await expect(page).not.toHaveURL(/compose/);
		await page.setViewportSize(FITTED_SIZES[2]);
		await expectFitsWidth(page);
	});
});
