import { expect, test, type Page } from './test';
import {
	appReady,
	isoDaysAfter,
	mention,
	mentionNew,
	openEverythingAhead,
	serverToday
} from './app';
import { seedHousehold } from './seed';
import { expectFitsWidth } from './width';

// Home's composer across the 48rem switch between inline and sheet (docs/dev/02 §2.22.1); nothing is saved.

const DESKTOP = { width: 1194, height: 834 };
const PHONE = { width: 390, height: 844 };
const SMALL_PHONE = { width: 360, height: 800 };
const TEXT = 'Kaffee mit Lena, sie zieht bald um.';

const field = (page: Page) => page.getByLabel('What happened?');
const sheet = (page: Page) => page.getByTestId('compose-sheet');
const pencil = (page: Page) => page.getByRole('link', { name: 'Write a moment' });
const day = (page: Page) => page.locator('input[name="entryDate"]');
const tab = (page: Page, name: string) => page.getByRole('tab', { name });
const save = (page: Page) => page.getByRole('button', { name: /^Save/ });
const PIXEL = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpKmQAAAABJRU5ErkJggg==',
	'base64'
);

async function pickYesterday(page: Page): Promise<string> {
	const today = await day(page).inputValue();
	await page.getByRole('button', { name: /^Day: / }).click();
	await page.getByRole('menuitemradio', { name: /^Yesterday/ }).click();
	await expect(day(page)).not.toHaveValue(today);
	return day(page).inputValue();
}

async function ask(page: Page, question: string): Promise<void> {
	await tab(page, 'Ask').click();
	await page.getByLabel('Your question').fill(question);
	await page.getByTestId('ask-submit').click();
	await expect(page.getByTestId('ask-answer')).toBeVisible();
}

test.describe('from a wide window', () => {
	test.use({ viewport: DESKTOP });

	test('the draft moves into the sheet and back, as it was', async ({ page }) => {
		await page.goto('/');
		await appReady(page);
		await field(page).fill(TEXT);
		// The input is visually hidden; its label is what is tapped.
		await page.getByRole('switch', { name: 'Share with household' }).locator('xpath=..').click();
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

	test('a kept moment’s unsaved edit moves along', async ({ page, context }) => {
		await page.goto('/');
		await appReady(page);
		// Never back in reach, so nothing is filed.
		await context.setOffline(true);
		await mention(page, 'Lena', /Lena Brunner/);
		await field(page).pressSequentially(TEXT);
		await page.getByRole('button', { name: /^Save/ }).click();
		await page.getByTestId('outbox').getByRole('button', { name: 'Edit' }).click();
		await expect(field(page)).toHaveValue(new RegExp(TEXT));
		await field(page).press('End');
		await field(page).pressSequentially(' Geändert.');
		const edited = await field(page).inputValue();
		const changed = await pickYesterday(page);

		await page.setViewportSize(PHONE);
		await expect(sheet(page).getByLabel('What happened?')).toHaveValue(edited);
		await expect(day(page)).toHaveValue(changed);
		await page.setViewportSize(DESKTOP);
		await expect(field(page)).toHaveValue(edited);
		await expect(day(page)).toHaveValue(changed);
	});

	test('a person, a photo and the day move along', async ({ page }) => {
		await page.goto('/');
		await appReady(page);
		// A new person is known to this draft alone, so losing it would block Save.
		await mentionNew(page, 'Zora');
		await field(page).pressSequentially(TEXT);
		await page
			.locator('input[type="file"]')
			.setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PIXEL });
		await expect(page.getByTestId('photo-count')).toHaveText('1');
		const picked = await pickYesterday(page);
		const written = await field(page).inputValue();

		await page.setViewportSize(PHONE);
		await expect(sheet(page).getByLabel('What happened?')).toHaveValue(written);
		await expect(sheet(page).getByTestId('photo-count')).toHaveText('1');
		await expect(day(page)).toHaveValue(picked);
		await expect(save(page)).toBeEnabled();
		await page.setViewportSize(DESKTOP);
		await expect(page.getByTestId('photo-count')).toHaveText('1');
		await expect(day(page)).toHaveValue(picked);
		await expect(save(page)).toBeEnabled();
	});

	test('the assistant’s suggestions move along', async ({ page }) => {
		await page.goto('/');
		await appReady(page);
		await field(page).fill('Sandra wünscht sich ein Klavier. Erinnern: Notenbuch schicken.');
		await page.getByTestId('sort-it-out').click();
		await expect(page.getByTestId('composer-proposals')).toBeVisible();

		await page.setViewportSize(PHONE);
		await sheet(page).getByRole('button', { name: 'Suggestions (2)' }).click();
		await expect(sheet(page).getByTestId('composer-proposals')).toBeVisible();
		await page.setViewportSize(DESKTOP);
		await expect(page.getByTestId('composer-proposals')).toBeVisible();
	});

	test('choices made before any text move along, without opening the sheet', async ({ page }) => {
		await page.goto('/');
		await appReady(page);
		await page.getByRole('switch', { name: 'Share with household' }).locator('xpath=..').click();
		const picked = await pickYesterday(page);
		await tab(page, 'Ask').click();

		await page.setViewportSize(PHONE);
		// The inline composer leaving says the page took the phone layout.
		await expect(page.getByLabel('What happened?')).toHaveCount(0);
		await expect(sheet(page)).toHaveCount(0);
		// And back again with the composer never opened.
		await page.setViewportSize(DESKTOP);
		await expect(page.locator('input[name="visibility"]')).toHaveValue('private');
		await page.setViewportSize(PHONE);
		await pencil(page).click();
		await expect(tab(page, 'Moment')).toHaveAttribute('aria-selected', 'true');
		await expect(page.locator('input[name="visibility"]')).toHaveValue('private');
		await expect(day(page)).toHaveValue(picked);
	});

	test('choices held for an unopened composer give way to a kept moment being edited', async ({
		page,
		context
	}) => {
		await page.goto('/');
		await appReady(page);
		// Never back in reach, so nothing is filed.
		await context.setOffline(true);
		await mention(page, 'Lena', /Lena Brunner/);
		await field(page).pressSequentially(TEXT);
		await save(page).click();
		await expect(field(page)).toHaveValue('');
		await page.getByRole('switch', { name: 'Share with household' }).locator('xpath=..').click();

		await page.setViewportSize(PHONE);
		await page.getByTestId('outbox').getByRole('button', { name: 'Edit' }).click();
		await expect(sheet(page).getByLabel('What happened?')).toHaveValue(new RegExp(TEXT));
		await expect(page.locator('input[name="visibility"]')).toHaveValue('shared');
	});

	test('Write a moment with a person wins over choices held for an unopened composer', async ({
		page
	}) => {
		const name = `Vera Umbruch${crypto.randomUUID().slice(0, 8)}`;
		await page.goto('/');
		await appReady(page);
		// Tomorrow by the server's day, so the date stays in *Coming up* over midnight.
		const birthday = isoDaysAfter(await serverToday(page), 1);
		// A leap year, so 29 February stays a real date.
		const dates = { [name]: `1992${birthday.slice(4)}` };
		await seedHousehold(page, [name], [], {}, [], [], [], dates);
		await page.goto('/');
		await appReady(page);
		await page.getByRole('switch', { name: 'Share with household' }).locator('xpath=..').click();

		await page.setViewportSize(PHONE);
		await openEverythingAhead(page);
		const row = page.getByTestId('coming-up').locator('li', { hasText: name });
		await expect(row).toBeAttached();
		const showAll = page.getByTestId('coming-up').getByRole('button', { name: /^Show all/ });
		if (await showAll.isVisible()) await showAll.click();
		await row.getByRole('link', { name: 'Write a moment' }).click();
		await expect(sheet(page).getByText(`Goes to ${name}’s journal`)).toBeVisible();
	});

	test('an empty composer opens no sheet', async ({ page }) => {
		await page.goto('/');
		await appReady(page);

		await page.setViewportSize(PHONE);
		// The inline composer leaving says the page took the phone layout.
		await expect(page.getByLabel('What happened?')).toHaveCount(0);
		await expect(sheet(page)).toHaveCount(0);
	});

	test('the Ask tab keeps its question and its answer', async ({ page }) => {
		await page.goto('/');
		await appReady(page);
		await ask(page, 'What about Noah?');

		await page.setViewportSize(PHONE);
		await expect(sheet(page).getByLabel('Your question')).toHaveValue('What about Noah?');
		await expect(sheet(page).getByTestId('ask-answer')).toContainText('Noah Brunner');
		await expectFitsWidth(page);
	});
});

test.describe('from a phone', () => {
	test.use({ viewport: PHONE, hasTouch: true });

	test('a sheet closed with its text is not brought back by the switch', async ({ page }) => {
		await page.goto('/');
		await appReady(page);
		await pencil(page).click();
		await field(page).fill(TEXT);
		await page.keyboard.press('Escape');
		await expect(sheet(page)).toHaveCount(0);

		await page.setViewportSize(DESKTOP);
		await expect(field(page)).toHaveValue('');
	});

	test('Write a moment opens the moment after the sheet was closed on Ask', async ({ page }) => {
		await page.goto('/');
		await appReady(page);
		await pencil(page).click();
		await ask(page, 'What about Noah?');
		await page.keyboard.press('Escape');
		await expect(sheet(page)).toHaveCount(0);

		await pencil(page).click();
		await expect(tab(page, 'Moment')).toHaveAttribute('aria-selected', 'true');
		await expect(field(page)).toBeVisible();
		await tab(page, 'Ask').click();
		await expect(page.getByLabel('Your question')).toHaveValue('');
		await expect(page.getByTestId('ask-answer')).toHaveCount(0);
	});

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
