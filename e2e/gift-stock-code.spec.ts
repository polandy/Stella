import { expect, test, type Page } from './test';
import { appReady, signIn } from './app';
import { LOOKUP_DELAY_MS } from '../src/lib/gifts/code-lookup';

// A product code typed into *Add to stock* (docs/dev/02 §2.25.17), answered by the demo source.
// The demo knows two codes, so each test first takes out what an earlier attempt left.

const PHONE = { width: 390, height: 844 } as const;
const DUSTED = { code: '4002051741938', title: 'Abgestaubt! (Kosmos)' };
const MAZE = { code: '4005556264469', title: 'Das verrückte Labyrinth (Ravensburger)' };
const UNKNOWN_CODE = '4000000000006';
const WRONG_DIGIT = '4002051741939';
const BLURB = 'Schnelles Kartenspiel für 2 bis 6 Personen ab 7 Jahren.';

const cardOf = (page: Page, title: string) =>
	page.getByTestId('stock-item').filter({ hasText: title });
const sheetOf = (page: Page) => page.getByTestId('stock-sheet');

async function openStock(page: Page): Promise<void> {
	await page.goto('/gifts/stock');
	await appReady(page);
}

async function takeOut(page: Page, titles: string[]): Promise<void> {
	await openStock(page);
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
	await openStock(page);
}

async function openForm(page: Page, code: string) {
	await page.getByTestId('stock-add-fab').click();
	const sheet = sheetOf(page);
	await sheet.getByTestId('stock-code').fill(code);
	return sheet;
}

test.beforeEach(async ({ page }) => {
	await page.setViewportSize(PHONE);
	await signIn(page);
});

test('a code brings name, picture and description; the same code again counts one more', async ({
	page
}) => {
	await takeOut(page, [DUSTED.title]);
	await page.getByTestId('stock-add-fab').click();
	const sheet = sheetOf(page);
	const line = sheet.getByTestId('stock-code-line');
	const description = sheet.getByTestId('stock-description');
	const mark = sheet.getByTestId('stock-description-mark');
	const emptyOrRestore = sheet.getByTestId('stock-description-empty');
	const picture = sheet.getByTestId('stock-picture-remove');
	await expect(line).toHaveText(/^The number under the barcode\./);
	const lineHeight = (await line.boundingBox())!.height;
	expect(lineHeight).toBe(52);

	await sheet.getByTestId('stock-code').fill(DUSTED.code);
	await expect(line).toHaveText('Found: Demo · with a description');
	expect((await line.boundingBox())!.height).toBe(lineHeight);
	await expect(sheet.getByTestId('stock-title')).toHaveValue(DUSTED.title);
	await expect(description).toHaveValue(BLURB);
	await expect(mark).toHaveText('from the lookup');

	await emptyOrRestore.click();
	await expect(description).toHaveValue('');
	await expect(mark).toHaveText('suggestion emptied');
	await emptyOrRestore.click();
	await expect(description).toHaveValue(BLURB);

	await expect(picture.locator('img')).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
	await picture.click();
	await expect(picture).toHaveCount(0);
	await expect(sheet.getByTestId('stock-picture-line')).toHaveText('Suggestion left out');
	// What was left out stays out when only *Only you see it* asks again.
	const asked = page.waitForResponse((response) => response.url().includes('private=1'));
	await sheet.getByTestId('stock-private').check();
	await asked;
	await expect(line).toHaveText('Found: Demo · with a description');
	await expect(sheet.getByTestId('stock-picture-line')).toHaveText('Suggestion left out');
	await sheet.getByTestId('stock-private').uncheck();
	await expect(line).toHaveText('Found: Demo · with a description');
	await sheet.getByTestId('stock-picture-restore').click();
	await expect(sheet.getByTestId('stock-picture-line')).toHaveText('Suggested by the lookup');

	await sheet.getByTestId('stock-elsewhere').click();
	await sheet.getByTestId('stock-stored-at').fill('Attic, box 3');
	await sheet.getByTestId('stock-save').click();
	await expect(sheet).toBeHidden();
	const card = cardOf(page, DUSTED.title);
	const thumbnail = card.getByTestId('stock-item-picture').locator('img');
	await expect(thumbnail).toHaveAttribute('src', /^\/media\/.+\?thumb$/);
	const kept = await thumbnail.getAttribute('src');

	await openForm(page, DUSTED.code);
	await expect(line).toHaveText('Already in the stock: 1 bought · 1 free');
	await expect(sheet.getByTestId('stock-title')).toBeDisabled();
	await expect(sheet.getByTestId('stock-title')).toHaveValue(DUSTED.title);
	await expect(description).toBeDisabled();
	await expect(description).toHaveValue('');
	await expect(sheet.getByTestId('stock-picture-stored')).toBeVisible();
	await expect(picture).toHaveCount(0);
	// A private item is another one: nothing to count on.
	await sheet.getByTestId('stock-private').check();
	await expect(line).toHaveText('Found: Demo · with a description');
	await sheet.getByTestId('stock-private').uncheck();
	await expect(sheet.getByTestId('stock-save')).toHaveText('Count one more');
	await sheet.getByTestId('stock-save').click();
	await expect(sheet).toBeHidden();

	await expect(card).toContainText('2 bought');
	await expect(thumbnail).toHaveAttribute('src', kept!);
	const toast = page.getByText(`One more of “${DUSTED.title}” · Attic, box 3`);
	await expect(toast).toBeVisible();
	const fab = page.getByTestId('stock-add-fab');
	await expect
		.poll(async () => {
			const above = (await toast.boundingBox())!;
			return (await fab.boundingBox())!.y - (above.y + above.height);
		})
		.toBeGreaterThanOrEqual(0);

	await card.getByTestId('stock-item-edit').click();
	await expect(description).toHaveValue(BLURB);
	await expect(sheet.getByTestId('stock-code')).toHaveValue(DUSTED.code);
	await expect(line).toHaveText('This item’s code. Changing it looks nothing up.');
});

test('a corrected code takes its suggestions back; own words and a wrong digit are kept', async ({
	page
}) => {
	await takeOut(page, [DUSTED.title, MAZE.title]);
	const sheet = await openForm(page, DUSTED.code);
	const code = sheet.getByTestId('stock-code');
	const title = sheet.getByTestId('stock-title');
	const description = sheet.getByTestId('stock-description');
	await expect(description).toHaveValue(BLURB);

	await code.fill(MAZE.code);
	await expect(title).toHaveValue(MAZE.title);
	await expect(description).toHaveValue('');

	await code.fill(UNKNOWN_CODE);
	await expect(sheet.getByTestId('stock-code-line')).toHaveText(/^Nothing is known/);
	await expect(title).toHaveValue('');
	await expect(sheet.getByTestId('stock-picture-empty')).toBeVisible();

	await description.fill('My own words');
	await code.fill(DUSTED.code);
	await expect(title).toHaveValue(DUSTED.title);
	await expect(description).toHaveValue('My own words');

	const before = await page.getByTestId('stock-item').count();
	await code.fill(WRONG_DIGIT);
	await expect(sheet.getByTestId('stock-code-line')).toHaveText(/^The last digit does not fit/);
	await expect(sheet.getByTestId('stock-save')).toBeDisabled();
	await code.press('Enter');
	await expect(sheet).toBeVisible();
	await code.fill('123');
	await expect(sheet.getByTestId('stock-code-line')).toHaveText(/^A product code has 8, 12 or 13/);
	await expect(sheet.getByTestId('stock-save')).toBeDisabled();
	await openStock(page);
	await expect(page.getByTestId('stock-item')).toHaveCount(before);
});

test('a box waiting out its Undo is removed before the same code is added again', async ({
	page
}) => {
	// Once paused, only `runFor` moves the undo window.
	await page.clock.install();
	await takeOut(page, [MAZE.title]);
	const first = await openForm(page, MAZE.code);
	await expect(first.getByTestId('stock-title')).toHaveValue(MAZE.title);
	await first.getByTestId('stock-save').click();
	await expect(first).toBeHidden();
	const card = cardOf(page, MAZE.title);
	await expect(card).toHaveCount(1);
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);

	await card.getByRole('button', { name: `Remove “${MAZE.title}” from the stock` }).click();
	await expect(card).toHaveCount(0);
	const sheet = await openForm(page, MAZE.code);
	await page.clock.runFor(LOOKUP_DELAY_MS);
	await expect(sheet.getByTestId('stock-code-line')).toHaveText(/^Found: Demo/);
	await sheet.getByTestId('stock-save').click();
	await expect(sheet).toBeHidden();
	await openStock(page);
	await expect(card).toHaveCount(1);
	await expect(card).toContainText('1 bought');
});

test('without a connection the code is kept as the name and sent later', async ({
	page,
	context
}) => {
	await takeOut(page, [UNKNOWN_CODE]);
	await context.setOffline(true);
	const sheet = await openForm(page, UNKNOWN_CODE);
	await expect(sheet.getByTestId('stock-code-line')).toHaveText(/^No connection/);
	await sheet.getByTestId('stock-save').click();
	await expect(page.getByTestId('kept-stock')).toContainText(UNKNOWN_CODE);

	// Listened for before the way opens: coming online sends what is kept at once.
	const sent = page.waitForResponse(
		(response) => response.url().endsWith('/api/commands') && response.request().method() === 'POST'
	);
	await context.setOffline(false);
	expect((await sent).ok()).toBe(true);
	await expect(cardOf(page, UNKNOWN_CODE)).toHaveCount(1);
});

test('an item saved by its code alone says so, and looking up an unknown one finds nothing', async ({
	page
}) => {
	await takeOut(page, [UNKNOWN_CODE]);
	const sheet = await openForm(page, UNKNOWN_CODE);
	await expect(sheet.getByTestId('stock-code-line')).toHaveText(/^Nothing is known/);
	await sheet.getByTestId('stock-save').click();
	await expect(sheet).toBeHidden();

	const card = cardOf(page, UNKNOWN_CODE);
	await expect(card.getByTestId('stock-item-unnamed')).toHaveText('Name missing');
	const line = page.getByTestId('stock-unnamed');
	await expect(line).toContainText('1 without a name');
	// Out of reach: said in a toast, the list stays. The request is held to see the button meanwhile.
	const lookUp = line.getByRole('button', { name: 'Look up names' });
	const held = Promise.withResolvers<void>();
	await page.route('**/gifts/stock?/nameStock', async (route) => {
		await held.promise;
		await route.abort();
	});
	await lookUp.click();
	await expect(lookUp).toBeDisabled();
	held.resolve();
	await expect(page.getByText('Could not save the item.')).toBeVisible();
	await expect(lookUp).toBeEnabled();
	await expect(card).toBeVisible();
	await page.unroute('**/gifts/stock?/nameStock');
	await lookUp.click();
	await expect(page.getByText('0 named, 1 still without a name')).toBeVisible();
	await expect(card.getByTestId('stock-item-unnamed')).toBeVisible();

	await takeOut(page, [UNKNOWN_CODE]);
	await expect(line).toHaveCount(0);
});

test('looking up names puts the found name on the card and takes the count away', async ({
	page
}) => {
	await takeOut(page, [UNKNOWN_CODE, DUSTED.code, DUSTED.title]);
	const sheet = await openForm(page, DUSTED.code);
	await expect(sheet.getByTestId('stock-title')).toHaveValue(DUSTED.title);
	// The code typed over the suggestion is what an item without a name looks like.
	await sheet.getByTestId('stock-title').fill(DUSTED.code);
	await sheet.getByTestId('stock-save').click();
	await expect(sheet).toBeHidden();

	const line = page.getByTestId('stock-unnamed');
	await line.getByRole('button', { name: 'Look up names' }).click();
	await expect(page.getByText('All named')).toBeVisible();
	await expect(line).toHaveCount(0);
	const card = cardOf(page, DUSTED.title);
	await expect(card).toHaveCount(1);
	await expect(card.getByTestId('stock-item-unnamed')).toHaveCount(0);
});
