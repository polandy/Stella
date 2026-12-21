import { expect, test, type Page } from './test';
import { appReady, signIn } from './app';

// The household's gift stock (docs/dev/02 §2.25.17): added on a phone in a few taps, refused
// with its reason for a wrong count, changed and removed on a desktop. Every name is the run's own.

const PHONE = { width: 412, height: 839 } as const;
const DESKTOP = { width: 1280, height: 720 } as const;

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

async function openStock(page: Page): Promise<void> {
	await signIn(page);
	await page.goto('/gifts/stock');
	await appReady(page);
}

const cardOf = (page: Page, title: string) =>
	page.getByTestId('stock-item').filter({ hasText: title });

test('on a phone, + Stock adds three alike presents with their place', async ({ page }) => {
	await page.setViewportSize(PHONE);
	await openStock(page);
	const letters = runLetters();
	const title = `Brio train ${letters}`;
	const place = `Attic box ${letters}`;

	await expect(page.getByTestId('stock-add')).toBeHidden();
	await page.getByTestId('stock-add-fab').click();
	const sheet = page.getByTestId('stock-sheet');
	await sheet.getByTestId('stock-title').fill(title);
	await sheet.getByRole('button', { name: 'One more' }).click();
	await sheet.getByRole('button', { name: 'One more' }).click();
	await expect(sheet.getByTestId('stock-count')).toHaveValue('3');
	await sheet.getByTestId('stock-elsewhere').click();
	await sheet.getByTestId('stock-stored-at').fill(place);
	await sheet.getByTestId('stock-save').click();

	const card = cardOf(page, title);
	await expect(card.getByTestId('stock-item-free')).toHaveText('3 free');
	await expect(card.getByTestId('stock-item-count')).toHaveText('3 bought');
	await expect(card.getByTestId('stock-item-place')).toHaveText(place);
	await expect(sheet).toBeHidden();

	// The tab bar leads back to the ideas, opened on the view asked for.
	await page.getByTestId('gift-list-view').getByRole('tab', { name: 'By occasion' }).click();
	await expect(page).toHaveURL(/\/gifts\?view=occasion$/);
	await expect(page.getByTestId('gift-list-stock-free')).toBeVisible();
});

test('on a desktop, a wrong count is refused, then the item is changed and removed', async ({
	page
}) => {
	await page.setViewportSize(DESKTOP);
	await openStock(page);
	const letters = runLetters();
	const title = `Picture book ${letters}`;

	await expect(page.getByTestId('stock-add-fab')).toBeHidden();
	await page.getByTestId('stock-add').click();
	const sheet = page.getByTestId('stock-sheet');
	await sheet.getByTestId('stock-title').fill(title);
	await sheet.getByTestId('stock-count').fill('0');
	await sheet.getByTestId('stock-save').click();
	await expect(sheet.getByRole('alert')).toHaveText('Enter how many, from 1 to 99.');
	await expect(cardOf(page, title)).toHaveCount(0);

	// The positive control: the same form saves once the count is in range.
	await sheet.getByTestId('stock-count').fill('2');
	await sheet.getByTestId('stock-save').click();
	const card = cardOf(page, title);
	await expect(card.getByTestId('stock-item-free')).toHaveText('2 free');

	await card.getByTestId('stock-item-edit').click();
	await expect(sheet.getByTestId('stock-count')).toHaveValue('2');
	await sheet.getByTestId('stock-count').fill('5');
	await sheet.getByRole('button', { name: 'Save' }).click();
	await expect(card.getByTestId('stock-item-count')).toHaveText('5 bought');

	await card.getByRole('button', { name: `Remove “${title}” from the stock` }).click();
	await expect(cardOf(page, title)).toHaveCount(0);
	await page.reload();
	await appReady(page);
	await expect(cardOf(page, title)).toHaveCount(0);
	await expect(
		page.getByTestId('stock-list').or(page.getByText('Nothing in the stock yet.'))
	).toBeVisible();
});

test('the palette opens the stock with its form ready', async ({ page }) => {
	await page.setViewportSize(DESKTOP);
	await signIn(page);
	await page.goto('/');
	await appReady(page);
	await page.keyboard.press('Control+k');
	const palette = page.getByRole('dialog', { name: 'Jump to' });
	await palette.getByRole('combobox').fill('stock');
	await palette.getByRole('option', { name: /^Add to stock/ }).click();
	await expect(page).toHaveURL(/\/gifts\/stock\?add$/);
	await expect(page.getByTestId('stock-sheet')).toBeVisible();
	await expect(page.getByTestId('stock-sheet').getByTestId('stock-title')).toBeFocused();
});
