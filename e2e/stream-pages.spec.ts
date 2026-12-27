import { expect, test, type Page } from './test';
import { appReady, pickPerson, signIn } from './app';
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

	/** Holds every data request; the returned function lets all held so far go. */
	async function holdData(page: Page): Promise<() => void> {
		const held: (() => void)[] = [];
		await page.route('**/__data.json*', async (route) => {
			await new Promise<void>((resolve) => held.push(resolve));
			await route.continue();
		});
		return () => {
			for (const release of held.splice(0)) release();
		};
	}

	/** Starts loading the next page, then opens the write sheet over it. */
	async function openSheetWhileLoading(page: Page): Promise<() => void> {
		const release = await holdData(page);
		const foot = page.getByTestId('stream-foot');
		const asked = page.waitForRequest(/__data\.json.*pages=2/);
		await foot.scrollIntoViewIfNeeded();
		await asked;
		await page.locator('nav').getByRole('link', { name: 'Write a moment' }).click();
		return release;
	}

	test('a page that lands late leaves the open write sheet and its text', async ({ page }) => {
		const foot = page.getByTestId('stream-foot');
		const sheet = page.getByTestId('compose-sheet');
		const field = page.getByLabel('What happened?');
		const release = await openSheetWhileLoading(page);
		await field.fill('Typed while loading');

		release();
		await expect(foot).toHaveAttribute('data-pages', '2');
		await expect(sheet).toBeVisible();
		await expect(field).toHaveValue('Typed while loading');
		await expect(page).toHaveURL(/[?&]pages=2&compose$/);
		// Closing loads again, so nothing is held any more.
		await page.unroute('**/__data.json*');
		for (const size of FITTED_SIZES) {
			// From 48rem on there is no sheet, so the tablet is checked once it is closed.
			if (size.width >= 768) await page.keyboard.press('Escape');
			await page.setViewportSize(size);
			await expectFitsWidth(page);
		}
		await expect(sheet).toHaveCount(0);
		await expect(foot).toHaveAttribute('data-pages', '2');
		await expect(page).toHaveURL(/[?&]pages=2$/);
	});

	test('closing that sheet leaves an address that Back and a reload draw alike', async ({
		page
	}) => {
		const foot = page.getByTestId('stream-foot');
		const rows = page.getByTestId('stream').locator('article');
		const release = await openSheetWhileLoading(page);
		release();
		await expect(page).toHaveURL(/[?&]pages=2&compose$/);
		await page.unroute('**/__data.json*');

		await page.keyboard.press('Escape');
		await expect(page.getByTestId('compose-sheet')).toHaveCount(0);
		await expect(page).toHaveURL(/[?&]pages=2$/);
		const shown = await rows.count();
		expect(shown).toBeGreaterThan(PAGE_SIZE);

		await page
			.getByTestId('stream')
			.locator('article a[href^="/contacts/"]:not(.moment-open)')
			.first()
			.click();
		await expect(page).toHaveURL(/\/contacts\//);
		await page.goBack();
		await expect(page).toHaveURL(/[?&]pages=2$/);
		await expect(foot).toHaveAttribute('data-pages', '2');
		await expect(rows).toHaveCount(shown);

		await page.reload();
		await appReady(page);
		await expect(foot).toHaveAttribute('data-pages', '2');
		await expect(rows).toHaveCount(shown);
	});

	test('the sheet a page landed under is still open after a reload', async ({ page }) => {
		const release = await openSheetWhileLoading(page);
		release();
		await expect(page).toHaveURL(/[?&]pages=2&compose$/);

		await page.reload();
		await appReady(page);

		await expect(page.getByTestId('compose-sheet')).toBeVisible();
	});

	test('a page overtaken by a save from the sheet leaves the address alone', async ({ page }) => {
		const foot = page.getByTestId('stream-foot');
		const release = await openSheetWhileLoading(page);
		await page.getByTestId('quick-forms').getByRole('button', { name: 'To-do' }).click();
		const form = page.getByTestId('quick-form');
		await pickPerson(form.getByRole('combobox', { name: 'About whom' }), 'Lena Brunner');
		await form.getByLabel('What is to do?').fill('Sieve the flour');
		const saving = page.waitForRequest('**/__data.json*');
		await form.getByRole('button', { name: 'Save to-do' }).click();
		await saving;

		release();
		await expect(foot).toHaveAttribute('data-loading', 'false');
		await expect(page).not.toHaveURL(/pages=/);
		release();
		await expect(page.getByTestId('compose-sheet')).toHaveCount(0);
	});
});
