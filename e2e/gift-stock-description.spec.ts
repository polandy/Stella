import { expect, FIXED_NOW, test, type Page } from './test';
import { appReady, signIn } from './app';

// A stock item's description and capture day (docs/dev/02 §2.25.17): typed by hand, found by the
// search, emptied again; the day comes from when the item was noted. Names are the run's own.

const PHONE = { width: 390, height: 844 } as const;
const DAY_MS = 24 * 60 * 60 * 1000;
// Ten days before the server's fixed today.
const CAPTURED_DAY = '5 June 2050';

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

const cardOf = (page: Page, title: string) =>
	page.getByTestId('stock-item').filter({ hasText: title });

async function openStock(page: Page): Promise<void> {
	await page.goto('/gifts/stock');
	await appReady(page);
}

/** A valid EAN-13 the demo source does not know, so no other attempt has an item under it. */
function runCode(): string {
	const digits = Array.from(crypto.getRandomValues(new Uint8Array(10)), (byte) => byte % 10);
	const body = [4, 0, ...digits];
	const sum = body.reduce((total, digit, i) => total + digit * (i % 2 === 0 ? 1 : 3), 0);
	return [...body, (10 - (sum % 10)) % 10].join('');
}

async function stockHits(page: Page, query: string) {
	await page.goto(`/search?q=${encodeURIComponent(query)}`);
	await expect(page.getByRole('heading', { name: 'Search', exact: true })).toBeVisible();
	return page.getByTestId('search-stock');
}

test('a description is typed, found by the search and emptied; the day is the capture day', async ({
	page
}) => {
	await page.setViewportSize(PHONE);
	await signIn(page);
	// The device's clock dates the add, so the capture day is one the test chose, not today.
	await page.clock.setFixedTime(new Date(new Date(FIXED_NOW).getTime() - 10 * DAY_MS));
	await openStock(page);

	const letters = runLetters();
	const title = `Puzzle ${letters}`;
	const word = `glowworm${letters}`;
	const description = `A night forest.\nWith a ${word}.`;
	const sheet = page.getByTestId('stock-sheet');
	const field = sheet.getByTestId('stock-description');
	const hint = sheet.getByTestId('stock-description-hint');
	const empty = sheet.getByTestId('stock-description-empty');

	await page.getByTestId('stock-add-fab').click();
	await sheet.getByTestId('stock-title').fill(title);
	await expect(hint).toHaveText('Helps when searching.');
	await expect(empty).toBeDisabled();
	await expect(sheet.getByTestId('stock-added-on')).toHaveCount(0);
	await field.fill('a'.repeat(600));
	await expect(field).toHaveAttribute('maxlength', '600');
	await expect(hint).toHaveText('600 of 600 characters');
	await field.fill(description);
	await expect(hint).toHaveText(`${description.length} of 600 characters`);
	await sheet.getByTestId('stock-save').click();
	await expect(sheet).toBeHidden();

	const card = cardOf(page, title);
	await expect(card.getByTestId('stock-item-day')).toHaveText(/^bought /);
	await expect(card).not.toContainText(word);

	// Without a purchase day the card shows the capture day, and the shop stands by itself.
	await card.getByTestId('stock-item-edit').click();
	await expect(field).toHaveValue(description);
	await expect(sheet.getByTestId('stock-added-on')).toHaveText(`Added on ${CAPTURED_DAY}`);
	await sheet.getByTestId('stock-more').click();
	const boughtOn = sheet.getByRole('group', { name: 'Bought on' });
	await boughtOn.getByLabel('Day', { exact: true }).fill('');
	await boughtOn.getByLabel('Month').selectOption('');
	await boughtOn.getByLabel('Year', { exact: true }).fill('');
	await sheet.getByLabel('Bought at').fill('the toy shop');
	await sheet.getByRole('button', { name: 'Save' }).click();
	await expect(sheet).toBeHidden();
	await expect(card.getByTestId('stock-item-day')).toHaveText([
		'at the toy shop',
		`added on ${CAPTURED_DAY}`
	]);

	await expect((await stockHits(page, word)).getByTestId('search-count')).toHaveText('1');

	await openStock(page);
	await card.getByTestId('stock-item-edit').click();
	await empty.click();
	await expect(field).toHaveValue('');
	await expect(hint).toHaveText('Helps when searching.');
	await expect(empty).toBeDisabled();
	await sheet.getByRole('button', { name: 'Save' }).click();
	await expect(sheet).toBeHidden();
	await card.getByTestId('stock-item-edit').click();
	await expect(field).toHaveValue('');
	await expect(sheet.getByTestId('stock-added-on')).toHaveText(`Added on ${CAPTURED_DAY}`);

	await expect(await stockHits(page, word)).toHaveCount(0);
});

test('a saved change keeps the code and the description', async ({ page }) => {
	await page.setViewportSize(PHONE);
	await signIn(page);
	await openStock(page);
	const letters = runLetters();
	const title = `Marble run ${letters}`;
	const word = `toadstool${letters}`;
	const description = `Wooden ramps with a ${word}.`;
	const code = runCode();
	const sheet = page.getByTestId('stock-sheet');

	await page.getByTestId('stock-add-fab').click();
	await sheet.getByTestId('stock-code').fill(code);
	await expect(sheet.getByTestId('stock-code-line')).toHaveText(/^Nothing is known/);
	await sheet.getByTestId('stock-title').fill(title);
	await sheet.getByTestId('stock-description').fill(description);
	await sheet.getByTestId('stock-save').click();
	await expect(sheet).toBeHidden();

	const card = cardOf(page, title);
	await card.getByTestId('stock-item-edit').click();
	await sheet.getByTestId('stock-count').fill('4');
	await sheet.getByRole('button', { name: 'Save' }).click();
	await expect(sheet).toBeHidden();
	await expect(card.getByTestId('stock-item-count')).toHaveText('4 bought');

	await openStock(page);
	await card.getByTestId('stock-item-edit').click();
	await expect(sheet.getByTestId('stock-code')).toHaveValue(code);
	await expect(sheet.getByTestId('stock-description')).toHaveValue(description);
	await expect((await stockHits(page, word)).getByTestId('search-count')).toHaveText('1');
});

test('a waiting add shows no day; the sent item shows one', async ({ page, context }) => {
	await page.setViewportSize(PHONE);
	await signIn(page);
	await openStock(page);
	const title = `Spinning top ${runLetters()}`;

	await context.setOffline(true);
	await page.getByTestId('stock-add-fab').click();
	const sheet = page.getByTestId('stock-sheet');
	await sheet.getByTestId('stock-title').fill(title);
	await sheet.getByTestId('stock-save').click();
	const kept = page.getByTestId('kept-stock');
	await expect(kept).toContainText(title);
	await expect(kept).not.toContainText(/added on|bought|20\d\d/i);

	// Listened for before the way opens: coming online sends what is kept at once.
	const sent = page.waitForResponse(
		(response) => response.url().endsWith('/api/commands') && response.request().method() === 'POST'
	);
	await context.setOffline(false);
	expect((await sent).ok()).toBe(true);
	await expect(cardOf(page, title).getByTestId('stock-item-day')).toHaveText(/^bought /);
});
