import { expect, test, type Page } from './test';
import { appReady, signIn } from './app';
import { barsOf, putCamera } from './barcode';

// Several articles in a row in the scan sheet (docs/dev/02 §2.25.17), answered by the demo source.

const PHONE = { width: 390, height: 844 } as const;
const DUSTED = { code: '4002051741938', title: 'Abgestaubt! (Kosmos)' };
const MAZE = { code: '4005556264469', title: 'Das verrückte Labyrinth (Ravensburger)' };
const UNKNOWN_CODE = '4000000000006';
const MARKER = 'Series marker';
const PLACE = 'Attic, the box by the window';

const formOf = (page: Page) => page.getByTestId('stock-sheet');
const sheetOf = (page: Page) => page.getByTestId('scan-sheet');
const cardOf = (page: Page, title: string) =>
	page.getByTestId('stock-item').filter({ hasText: title });
/** An empty `code` shows the camera a blank table. */
const show = (page: Page, code: string) =>
	page.evaluate((bars) => (window.cameraBars = bars), code && barsOf(code));
const boxOf = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;

async function takeOut(page: Page, titles: string[]): Promise<void> {
	await page.goto('/gifts/stock');
	await appReady(page);
	for (const title of titles) {
		const ids = await cardOf(page, title)
			.locator('input[name="stockItemId"]')
			.evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
		for (const stockItemId of ids) {
			const response = await page.request.post('/gifts/stock?/removeStock', {
				form: { stockItemId },
				headers: { origin: new URL(page.url()).origin }
			});
			expect(response.ok()).toBe(true);
		}
	}
}

async function openScanner(page: Page): Promise<void> {
	await page.goto('/gifts/stock?add');
	await appReady(page);
	await formOf(page).getByTestId('stock-scan').click();
	await expect(sheetOf(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
	await page.setViewportSize(PHONE);
	await signIn(page);
});

// Other specs ask about the same codes.
test.afterEach(async ({ page, context }) => {
	await context.setOffline(false);
	await takeOut(page, [DUSTED.title, MAZE.title, MAZE.code, UNKNOWN_CODE, 'Kite', MARKER]);
});

test('one box after another is added without leaving the camera', async ({ page }) => {
	await takeOut(page, [DUSTED.title, MAZE.title]);
	await putCamera(page, { bars: '' });
	await openScanner(page);
	const sheet = sheetOf(page);
	const card = sheet.getByTestId('scan-card');
	const save = sheet.getByTestId('scan-save');
	const recent = sheet.getByTestId('scan-recent');

	await show(page, DUSTED.code);
	await expect(card).toHaveAttribute('data-kind', 'found');
	await expect(card).toContainText(`${DUSTED.code} · Demo`);
	await expect(card).toContainText('Schnelles Kartenspiel');
	await expect(save).toHaveText('Add to stock · keep scanning');
	const place = await boxOf(page, 'scan-save');
	const result = await boxOf(page, 'scan-result');
	expect(result.height).toBe(252);
	expect(place.y + place.height).toBeLessThanOrEqual(result.y + result.height);
	await sheet.getByTestId('scan-picture-remove').click();
	await sheet.getByTestId('scan-picture-restore').click();
	await expect(sheet.getByTestId('scan-picture-remove')).toBeVisible();
	await show(page, '');
	await save.click();
	await expect(card).toHaveCount(0);
	await expect(recent).toHaveText(`Just added · 1 · last: ${DUSTED.title}`);

	await show(page, MAZE.code);
	await expect(card).toContainText(MAZE.title);
	expect((await boxOf(page, 'scan-save')).y).toBe(place.y);
	await sheet.getByTestId('scan-picture-remove').click();
	await show(page, '');
	await save.click();
	await expect(recent).toHaveText(`Just added · 2 · last: ${MAZE.title}`);

	await show(page, DUSTED.code);
	await expect(card).toHaveAttribute('data-kind', 'inStock');
	await expect(card).toContainText('1 bought · 1 free');
	await expect(sheet.getByTestId('scan-result')).toContainText('That makes 2.');
	await expect(save).toHaveText('Count one more · keep scanning');
	expect((await boxOf(page, 'scan-save')).y).toBe(place.y);
	await show(page, '');
	// Refused: the card stays, and says why.
	await sheet.getByTestId('stock-count').fill('99');
	await save.click();
	await expect(sheet.getByTestId('scan-refusal')).toHaveText('Enter how many, from 1 to 99.');
	await expect(card).toBeVisible();
	await sheet.getByTestId('stock-count').fill('1');
	await save.click();
	await expect(recent).toHaveText(`Just added · 3 · last: ${DUSTED.title}`);

	// *Done* while the last add is still on its way: held back here until the sheet is gone.
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	const gate = Promise.withResolvers<void>();
	await page.route('**/api/commands', async (route) => {
		await gate.promise;
		await route.continue();
	});
	await show(page, MAZE.code);
	await expect(card).toHaveAttribute('data-kind', 'inStock');
	await show(page, '');
	const asked = page.waitForRequest('**/api/commands');
	await save.click();
	await asked;
	await sheet.getByTestId('scan-done').click();
	await expect(sheet).toHaveCount(0);
	await expect(formOf(page)).toBeHidden();
	gate.resolve();
	await expect(cardOf(page, MAZE.title)).toContainText('2 bought');
	await expect(cardOf(page, DUSTED.title)).toContainText('2 bought');
	await expect(cardOf(page, DUSTED.title).getByTestId('stock-item-picture')).toBeVisible();
	await expect(cardOf(page, MAZE.title).getByTestId('stock-item-picture')).toHaveCount(0);
	expect(errors).toEqual([]);
});

test('an unknown code takes a name, and without a connection the code is kept', async ({
	page,
	context
}) => {
	await takeOut(page, [UNKNOWN_CODE, 'Kite', MAZE.title, MAZE.code, MARKER]);
	// A box somewhere, so the card has a place to offer.
	await page.goto('/gifts/stock?add');
	await appReady(page);
	await formOf(page).getByTestId('stock-title').fill(MARKER);
	await formOf(page).getByTestId('stock-elsewhere').click();
	await formOf(page).getByTestId('stock-stored-at').fill(PLACE);
	await formOf(page).getByTestId('stock-save').click();
	await expect(formOf(page)).toBeHidden();
	await putCamera(page, { refusal: 'NotAllowedError' });
	await openScanner(page);
	const sheet = sheetOf(page);
	const card = sheet.getByTestId('scan-card');
	const save = sheet.getByTestId('scan-save');
	const typeCode = async (code: string) => {
		await sheet.getByTestId('scan-code').fill(code);
		await sheet.getByTestId('scan-look-up').click();
	};

	await typeCode(UNKNOWN_CODE);
	await expect(card).toHaveAttribute('data-kind', 'unknown');
	await expect(card).toContainText('Nothing is known about this code.');
	// The button pressed is gone; the keyboard stays at the card.
	await expect(sheet.getByTestId('scan-result')).toBeFocused();
	await sheet.getByTestId('scan-name').fill('Kite');
	const chip = sheet.getByTestId('scan-places').getByRole('button', { name: PLACE });
	await chip.click();
	await expect(chip).toHaveAttribute('aria-pressed', 'true');
	const place = await boxOf(page, 'scan-save');
	await save.click();
	await expect(sheet.getByTestId('scan-recent')).toHaveText('Just added · 1 · last: Kite');
	await expect(sheet.getByTestId('scan-code')).toHaveValue('');

	await context.setOffline(true);
	await typeCode(MAZE.code);
	await expect(card).toHaveAttribute('data-kind', 'later');
	await expect(card).toContainText('name to follow');
	await expect(save).toHaveText('Keep · keep scanning');
	await expect(chip).toHaveAttribute('aria-pressed', 'true');
	expect((await boxOf(page, 'scan-save')).y).toBe(place.y);
	await save.click();
	await expect(sheet.getByTestId('scan-recent')).toHaveText(`Just added · 2 · last: ${MAZE.code}`);
	await sheet.getByTestId('scan-done').click();
	await expect(formOf(page)).toBeHidden();
	await expect(page.getByTestId('kept-stock')).toContainText(MAZE.code);

	const sent = page.waitForResponse(
		(response) => response.url().endsWith('/api/commands') && response.request().method() === 'POST'
	);
	await context.setOffline(false);
	expect((await sent).ok()).toBe(true);
	await expect(page.getByTestId('kept-stock')).toHaveCount(0);
	await expect(cardOf(page, 'Kite')).toContainText(PLACE);
	await expect(cardOf(page, MAZE.code)).toContainText(PLACE);
});

test('a refused add leaves the form, and a private one never goes by a card', async ({ page }) => {
	await takeOut(page, [MAZE.title]);
	await page.goto('/gifts/stock?add');
	await appReady(page);
	await formOf(page).getByTestId('stock-code').fill(MAZE.code);
	await expect(formOf(page).getByTestId('stock-title')).toHaveValue(MAZE.title);
	await formOf(page).getByTestId('stock-save').click();
	await expect(formOf(page)).toBeHidden();

	await putCamera(page, { bars: '' });
	await openScanner(page);
	const sheet = sheetOf(page);
	const count = sheet.getByTestId('stock-count');
	await show(page, MAZE.code);
	await expect(sheet.getByTestId('scan-card')).toHaveAttribute('data-kind', 'inStock');
	await show(page, '');
	await count.fill('5');
	await sheet.getByRole('button', { name: 'One more', exact: true }).click();
	await expect(count).toHaveValue('6');
	await count.fill('99');
	await sheet.getByTestId('scan-save').click();
	await expect(sheet.getByTestId('scan-refusal')).toBeVisible();
	// Nothing was added, so the form is still there.
	await sheet.getByTestId('scan-done').click();
	await expect(sheet).toHaveCount(0);
	await expect(formOf(page)).toBeVisible();

	await formOf(page).getByTestId('stock-private').check();
	await formOf(page).getByTestId('stock-scan').click();
	await show(page, UNKNOWN_CODE);
	await expect(sheet).toHaveCount(0);
	await expect(formOf(page).getByTestId('stock-code')).toHaveValue(UNKNOWN_CODE);
	await expect(formOf(page).getByTestId('stock-private')).toBeChecked();
});
