import { expect, test, type Page } from '@playwright/test';
import { appReady } from './app';

/*
 * *Ask* on Home's composer (docs/dev/02 §2.28.8), against the demo's scripted stand-in
 * (`STELLA_ASSISTANT_DEMO`): a question naming a person looks them up and answers from their
 * records, cited as links Stella built; the command palette hands a typed question over. It
 * writes nothing, so the cases share the demo household freely.
 */

const PIXEL_9_PRO = { width: 412, height: 915 };
const QUESTION = 'What about Noah?';

const modes = (page: Page) => page.getByRole('tablist', { name: 'What to do' });
const question = (page: Page) => page.getByLabel('Your question');
const answer = (page: Page) => page.getByTestId('ask-answer');

/** Asks on the shown composer and waits for the answer. */
async function askNoah(page: Page): Promise<void> {
	await modes(page).getByRole('tab', { name: 'Ask' }).click();
	await question(page).fill(QUESTION);
	await page.getByTestId('ask-submit').click();
	await expect(answer(page)).toBeVisible();
}

/** The answer names Noah, links his page first and says the lookup it ran. */
async function expectNoahAnswered(page: Page): Promise<void> {
	await expect(answer(page)).toContainText('Noah Brunner');
	const first = answer(page).getByTestId('ask-sources').getByRole('link').first();
	await expect(first).toContainText('Noah Brunner');
	await expect(first).toHaveAttribute('href', /^\/contacts\/[^/#?]+$/);
	await expect(answer(page).getByTestId('ask-looked-up')).toHaveText('Looked up: Noah');
}

test('a question is answered from the records, each source a link to it', async ({ page }) => {
	await page.goto('/');
	await appReady(page);
	await askNoah(page);
	await expectNoahAnswered(page);

	const first = answer(page).getByTestId('ask-sources').getByRole('link').first();
	const href = await first.getAttribute('href');
	await first.click();
	await expect(page).toHaveURL(new RegExp(`${href}$`));
	await expect(page.getByRole('heading', { level: 1, name: 'Noah Brunner' })).toBeVisible();
});

test('the answer reads as the member: another member’s private note stays out', async ({
	page
}) => {
	await page.goto('/');
	await appReady(page);
	await askNoah(page);
	const sources = answer(page).getByTestId('ask-sources');
	await expect(sources).toContainText('Noah steht neu im Tor');
	await expect(sources).not.toContainText('Vulkane');
});

test('each mode keeps its own text, and closing the answer forgets it', async ({ page }) => {
	await page.goto('/');
	await appReady(page);
	await page.getByLabel('What happened?').fill('Kaffee mit Lena.');
	await askNoah(page);

	await modes(page).getByRole('tab', { name: 'Moment' }).click();
	await expect(page.getByLabel('What happened?')).toHaveValue('Kaffee mit Lena.');
	await expect(question(page)).toBeHidden();
	await modes(page).getByRole('tab', { name: 'Ask' }).click();
	await expect(question(page)).toHaveValue(QUESTION);
	await expect(answer(page)).toBeVisible();

	await answer(page).getByRole('button', { name: 'Close the answer' }).click();
	await expect(answer(page)).toHaveCount(0);
	await expect(question(page)).toHaveValue(QUESTION);
});

test('the palette hands a typed question to Ask, which asks at once', async ({ page }) => {
	await page.goto('/contacts');
	await appReady(page);
	await page.keyboard.press('ControlOrMeta+k');
	const palette = page.getByRole('dialog', { name: 'Jump to' });
	await page.getByRole('combobox', { name: 'Jump to' }).fill(QUESTION);
	await palette.getByRole('option', { name: `Ask Stella: “${QUESTION}”` }).click();

	await expect(page).toHaveURL(/\/\?compose&ask=What%20about%20Noah%3F$/);
	await expect(modes(page).getByRole('tab', { name: 'Ask' })).toHaveAttribute(
		'aria-selected',
		'true'
	);
	await expect(question(page)).toHaveValue(QUESTION);
	await expectNoahAnswered(page);
});

test.describe('on a phone', () => {
	test.use({ viewport: PIXEL_9_PRO, hasTouch: true });

	test('the sheet switches to Ask and shows the answer under the question', async ({ page }) => {
		await page.goto('/');
		await appReady(page);
		await page.locator('nav').getByRole('link', { name: 'Write a moment' }).click();
		const sheet = page.getByTestId('compose-sheet');
		await expect(sheet).toBeVisible();
		await askNoah(page);
		await expect(sheet.getByTestId('ask-answer')).toBeVisible();
		await expectNoahAnswered(page);
	});
});
