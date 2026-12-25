import { expect, test, type Page } from './test';
import { addPerson, openPerson, signIn } from './app';

// The people the shell carries reach a kept tab after a navigation and on coming back into view (docs/dev/04 §4.9); names carry this attempt's letters.

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** What ⌘K offers for `name`, anchored so the closing "Search everything for …" row is not counted. */
async function paletteOffers(page: Page, name: string) {
	await page.keyboard.press('Control+k');
	await page.keyboard.type(name);
	return page
		.getByRole('dialog', { name: 'Jump to' })
		.getByRole('option', { name: new RegExp(`^${name}`) });
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('finds a person added in another tab once this one navigates', async ({ page, context }) => {
	const first = `Zora${runLetters()}`;
	await openPerson(page, /Markus Brunner/);
	await addPerson(await context.newPage(), first, 'Neuhaus');

	await openPerson(page, /Vreni/);
	await expect(await paletteOffers(page, first)).toHaveCount(1);
});

test('finds a person added in another tab once this one is looked at again, without navigating', async ({
	page,
	context
}) => {
	const first = `Zora${runLetters()}`;
	await openPerson(page, /Markus Brunner/);
	await addPerson(await context.newPage(), first, 'Neuhaus');

	await page.bringToFront();
	// What the browser fires when a tab is shown again; a headless one never hides to begin with.
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

	await expect(await paletteOffers(page, first)).toHaveCount(1);
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'Add relationship' }).click();
	await page.locator('form[action="?/addRelationship"]').getByLabel('Person').fill(first);
	await expect(
		page.getByTestId('person-search-listbox').getByRole('option', { name: new RegExp(first) })
	).toHaveCount(1);
});

test('keeps the phone sheet and what is typed in it when the people are refreshed under it', async ({
	page,
	context
}) => {
	const first = `Zora${runLetters()}`;
	await page.setViewportSize({ width: 390, height: 844 });
	await page.locator('nav a[aria-label="Write a moment"]').click();
	await expect(page.getByTestId('compose-sheet')).toBeVisible();
	await page.getByLabel('What happened?').pressSequentially('typed while people changed');
	await addPerson(await context.newPage(), first, 'Neuhaus');

	await page.bringToFront();
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

	// The new person arriving is the signal that the refresh has landed, in the same commit that would reset the sheet.
	await expect(await paletteOffers(page, first)).toHaveCount(1);
	await page.keyboard.press('Escape');
	await expect(page.getByTestId('compose-sheet')).toBeVisible();
	await expect(page.getByLabel('What happened?')).toHaveValue('typed while people changed');
});
