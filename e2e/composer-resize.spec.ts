import { expect, test, type Page } from './test';
import { appReady } from './app';
import { expectFitsWidth } from './width';

// Home's composer across the 48rem switch between inline and sheet (docs/dev/02 §2.22.1); nothing is saved.

const DESKTOP = { width: 1194, height: 834 };
const PHONE = { width: 390, height: 844 };
const SMALL_PHONE = { width: 360, height: 800 };
const TEXT = 'Kaffee mit Lena, sie zieht bald um.';

const field = (page: Page) => page.getByLabel('What happened?');
const sheet = (page: Page) => page.getByTestId('compose-sheet');
const pencil = (page: Page) => page.getByRole('link', { name: 'Write a moment' });

test.describe('from a wide window', () => {
	test.use({ viewport: DESKTOP });

	test('the draft moves into the sheet and back, as it was', async ({ page }) => {
		await page.goto('/');
		await appReady(page);
		await field(page).fill(TEXT);
		await page.getByRole('switch', { name: 'Share with household' }).click();
		await expectFitsWidth(page);

		await page.setViewportSize(PHONE);
		await expect(sheet(page).getByLabel('What happened?')).toHaveValue(TEXT);
		await expect(sheet(page).locator('input[name="visibility"]')).toHaveValue('private');
		await expectFitsWidth(page);
		await page.setViewportSize(SMALL_PHONE);
		await expectFitsWidth(page);

		await field(page).fill(`${TEXT} Im März.`);
		await page.setViewportSize(DESKTOP);
		await expect(sheet(page)).toHaveCount(0);
		await expect(field(page)).toHaveValue(`${TEXT} Im März.`);
		await expect(page.locator('input[name="visibility"]')).toHaveValue('private');
	});

	test('an empty composer opens no sheet', async ({ page }) => {
		await page.goto('/');
		await appReady(page);

		await page.setViewportSize(PHONE);
		await expect(page.getByRole('combobox', { name: 'Find a person…' })).toBeVisible();
		await expect(sheet(page)).toHaveCount(0);
	});

	test('the Ask tab keeps its question and its answer', async ({ page }) => {
		await page.goto('/');
		await appReady(page);
		await page.getByRole('tab', { name: 'Ask' }).click();
		await page.getByLabel('Your question').fill('What about Noah?');
		await page.getByTestId('ask-submit').click();
		await expect(page.getByTestId('ask-answer')).toBeVisible();

		await page.setViewportSize(PHONE);
		await expect(sheet(page).getByLabel('Your question')).toHaveValue('What about Noah?');
		await expect(sheet(page).getByTestId('ask-answer')).toContainText('Noah Brunner');
		await expectFitsWidth(page);
	});
});

test.describe('from a phone', () => {
	test.use({ viewport: PHONE, hasTouch: true });

	test('the sheet’s draft shows inline once the window is wide', async ({ page }) => {
		await page.goto('/');
		await appReady(page);
		await pencil(page).click();
		await field(page).fill(TEXT);

		await page.setViewportSize(DESKTOP);
		await expect(sheet(page)).toHaveCount(0);
		await expect(field(page)).toHaveValue(TEXT);
		await expectFitsWidth(page);
	});
});
