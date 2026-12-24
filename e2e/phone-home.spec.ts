import { expect, test, type Page } from './test';
import { signIn } from './app';

// A quieter phone Home (docs/dev/05 §5.4, §5.5; docs/dev/02 §2.22.2); the pill's wording is `filter-pill.test.ts`'s, and only the URL's filter changes.

const PIXEL_9_PRO = { width: 412, height: 915 };
const NINA = 'Nina Brunner';

const topBar = (page: Page) => page.getByTestId('top-bar');
const addPerson = (page: Page) =>
	page.getByRole('banner').getByRole('link', { name: 'Add person' });
const searchButton = (page: Page) => topBar(page).getByRole('button', { name: 'Search' });
const pill = (page: Page) => page.getByRole('button', { name: /^Filter the stream/ });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Filter the stream' });
const sheetChip = (page: Page, name: string) =>
	sheet(page).getByRole('link', { name, exact: true });
const pillSummary = (page: Page) => page.getByTestId('stream-filter-pill').locator('span.truncate');
const chipRows = (page: Page) => page.getByRole('navigation', { name: 'Filter the stream' });
const streamItems = (page: Page) => page.getByTestId('stream').locator('article');

/** Opens the sheet from the pill; the pill is a native popover button, so it answers before hydration too. */
async function openSheet(page: Page): Promise<void> {
	await pill(page).click();
	await expect(sheet(page)).toBeVisible();
}

test.describe('on a phone', () => {
	test.use({ viewport: PIXEL_9_PRO, hasTouch: true });

	test('folds the chip rows into a Filter pill whose sheet narrows the stream', async ({
		page
	}) => {
		await signIn(page);
		await expect(pill(page)).toHaveAccessibleName('Filter the stream');
		await expect(chipRows(page)).toBeHidden();
		await expect(sheet(page)).toBeHidden();

		await openSheet(page);
		await expect(sheetChip(page, 'Everything')).toHaveAttribute('aria-current', 'true');
		await expect(sheet(page).getByRole('link', { name: 'Show everything' })).toHaveCount(0);

		// A chip narrows the stream in place: the URL says so, the sheet stays open to pick more.
		await sheetChip(page, 'New people').click();
		await expect(page).toHaveURL(/[?&]kind=person/);
		await expect(sheetChip(page, 'New people')).toHaveAttribute('aria-current', 'true');
		await expect(sheet(page)).toBeVisible();
		await expect(sheet(page).getByRole('link', { name: 'Show everything' })).toBeVisible();
		await expect(streamItems(page).first()).toBeVisible();
		await expect(streamItems(page).filter({ hasNotText: 'New person' })).toHaveCount(0);

		await sheet(page).getByRole('button', { name: 'Done' }).click();
		await expect(sheet(page)).toBeHidden();
		await expect(pill(page)).toHaveAccessibleName('Filter the stream, 1 active');
		await expect(pill(page)).toHaveClass(/bg-primary-soft/);
		await expect(pillSummary(page)).toHaveText('New people');

		// A member on top of the kind: two axes narrowed.
		await openSheet(page);
		await sheetChip(page, NINA).click();
		await expect(page).toHaveURL(/kind=person.*by=|by=.*kind=person/);
		await expect(sheetChip(page, NINA)).toHaveAttribute('aria-current', 'true');
		await sheet(page).getByRole('button', { name: 'Done' }).click();
		await expect(pill(page)).toHaveAccessibleName('Filter the stream, 2 active');
		await expect(pillSummary(page)).toHaveText(`New people · ${NINA}`);

		// The filter lives in the URL, so a reload keeps it.
		await page.reload();
		await expect(pill(page)).toHaveAccessibleName('Filter the stream, 2 active');
		await expect(pillSummary(page)).toHaveText(`New people · ${NINA}`);

		// Show everything takes both off, in the URL and on the pill.
		await openSheet(page);
		await sheet(page).getByRole('link', { name: 'Show everything' }).click();
		await expect(page).toHaveURL((url) => url.pathname === '/' && url.search === '');
		await expect(sheetChip(page, 'Everything')).toHaveAttribute('aria-current', 'true');
		await expect(pill(page)).toHaveAccessibleName('Filter the stream');
		await expect(pill(page)).not.toHaveClass(/bg-primary-soft/);
		await expect(pillSummary(page)).toHaveCount(0);
	});

	test('shows the logo where the one-word breadcrumb would be, centred on the top bar buttons', async ({
		page
	}) => {
		await signIn(page);
		const logo = page.getByRole('banner').getByRole('link', { name: 'Stella home' });
		await expect(logo).toBeVisible();
		await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveCount(0);

		// Measured, not read from the classes: an inline link sat 3px above the buttons' middle.
		const middle = async (box: { y: number; height: number } | null) => box!.y + box!.height / 2;
		const mark = await middle(await logo.getByRole('img', { name: 'Stella' }).boundingBox());
		const button = await middle(
			await page.getByRole('banner').getByRole('link', { name: 'Settings' }).boundingBox()
		);
		expect(Math.abs(mark - button)).toBeLessThanOrEqual(0.5);
	});

	test('keeps the breadcrumb, not the logo, everywhere but Home', async ({ page }) => {
		await signIn(page);
		await page.getByRole('link', { name: 'People' }).last().click();

		// A phone's trail is only the way back: on People that is Home (docs/dev/05 §5.4).
		await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Home');
		await expect(page.getByRole('banner').getByRole('link', { name: 'Stella home' })).toHaveCount(
			0
		);
	});

	test.describe('without JavaScript', () => {
		test.use({ javaScriptEnabled: false });

		test('opens the sheet, narrows the stream and closes it again', async ({ page }) => {
			// No shell to wait for: the page is read as the server sent it.
			await page.goto('/');
			if (new URL(page.url()).pathname === '/login') {
				await page.getByRole('button', { name: 'Sign in as demo user' }).click();
			}
			await expect(pill(page)).toHaveAccessibleName('Filter the stream');

			await openSheet(page);
			await sheetChip(page, 'Moments').click();
			// A full page load this time, so the sheet comes back closed with the pill narrowed.
			await expect(page).toHaveURL(/[?&]kind=moment/);
			await expect(pill(page)).toHaveAccessibleName('Filter the stream, 1 active');
			await expect(pillSummary(page)).toHaveText('Moments');

			await openSheet(page);
			await expect(sheetChip(page, 'Moments')).toHaveAttribute('aria-current', 'true');
			await sheet(page).getByRole('button', { name: 'Done' }).click();
			await expect(sheet(page)).toBeHidden();
			await expect(pill(page)).toBeVisible();
		});
	});
});

test('keeps the chip rows and a labelled Add person on a desktop', async ({ page }) => {
	await signIn(page);

	await expect(chipRows(page)).toBeVisible();
	await expect(
		chipRows(page).getByRole('link', { name: 'Everything', exact: true })
	).toHaveAttribute('aria-current', 'true');
	await expect(pill(page)).toBeHidden();
	await expect(addPerson(page).getByText('Add person')).toBeVisible();
	await expect(searchButton(page)).toBeVisible();
});
