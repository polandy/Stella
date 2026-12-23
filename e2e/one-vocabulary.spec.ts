import { expect, test, type Page } from './test';
import { addPerson, appReady, signIn } from './app';
import { atPhoneLooks, expectFitsWidth } from './width';

// One vocabulary: moment, Activity, Journal, Map (docs/dev/02 §2.7, §2.20, §2.23; docs/dev/05 §5.4); each case has its own person, and the German case hands the account back in English.

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** A surname only this case uses, capitalised as a name typed by hand would be. */
const surname = () => `Quillon${runLetters()}`;

/** Picks a language in Settings and waits for the page to answer in it. */
async function chooseLanguage(page: Page, language: string, settled: RegExp): Promise<void> {
	await page.goto('/settings');
	await page.getByRole('button', { name: language }).click();
	await expect(page.getByRole('heading', { name: settled })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('the person page writes a moment, and the journal keeps it as one', async ({ page }) => {
	await addPerson(page, 'Odile', surname());
	const personPage = new URL(page.url()).pathname;

	// The page's one primary action says what it makes; the old wording is gone.
	const write = page.getByTestId('identity-actions').getByRole('link', { name: 'Write a moment' });
	await expect(write).toBeVisible();
	await expect(page.getByText('Write in journal')).toHaveCount(0);
	await expect(
		page.locator('#section-story').getByRole('heading', { name: 'Activity' })
	).toBeVisible();

	// An empty journal invites the first moment (the primary opens the composer in place, docs/dev/05 §5.5).
	await page.getByRole('link', { name: 'Open journal' }).click();
	await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible();
	await appReady(page);
	await expect(page.getByText('No moments yet.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Write the first moment' })).toBeVisible();

	await page.getByRole('button', { name: 'Write a moment' }).click();
	await page
		.getByRole('textbox', { name: 'Moment', exact: true })
		.fill('built a sandcastle taller than herself');
	await page.getByRole('button', { name: 'Save moment' }).click();
	await expect(page.getByText('built a sandcastle taller than herself')).toBeVisible();

	// Back on her page, Activity names the item by what it is.
	await page.goto(personPage);
	await appReady(page);
	const item = page
		.locator('#section-story [data-story-item]')
		.filter({ hasText: 'built a sandcastle taller than herself' });
	await expect(item.getByText('Moment', { exact: true })).toBeVisible();
});

test('the navigation and the page title say Map', async ({ page }) => {
	await page.goto('/');
	await appReady(page);
	await page.getByRole('navigation').getByRole('link', { name: 'Map', exact: true }).click();
	await expect(page).toHaveTitle(/^Map/);
});

test('a palette row for an action has no trailing word', async ({ page }) => {
	await page.goto('/');
	await appReady(page);
	await page.keyboard.press('Control+K');
	const palette = page.getByRole('dialog', { name: 'Jump to' });
	await expect(palette.getByRole('option', { name: 'Write a moment' })).toHaveText(
		'Write a moment'
	);

	await atPhoneLooks(page, async () => {
		await expect(palette).toBeVisible();
	});
});

test('the palette row that searches everything keeps its trailing word', async ({ page }) => {
	await page.goto('/');
	await appReady(page);
	await page.keyboard.press('Control+K');
	const palette = page.getByRole('dialog', { name: 'Jump to' });
	await palette.getByRole('combobox').fill('zzz');
	await expect(palette.getByRole('option', { name: /^Search everything/ })).toHaveText(
		/^\s*Search everything for “zzz”\s+search\s*$/
	);
});

test('the renamed navigation and the palette fit every screen', async ({ page }) => {
	for (const size of [
		{ width: 360, height: 800 },
		{ width: 390, height: 844 },
		{ width: 1194, height: 834 }
	]) {
		await page.setViewportSize(size);
		await page.goto('/graph');
		await appReady(page);
		await expectFitsWidth(page);
		await page.keyboard.press('Control+K');
		await expect(page.getByRole('dialog', { name: 'Jump to' })).toBeVisible();
		await expectFitsWidth(page);
	}
});

test.describe('in German', () => {
	test.afterEach(async ({ page }) => {
		await chooseLanguage(page, 'English', /^Settings$/);
	});

	test('the person page offers to capture a moment, and the place stays the Tagebuch', async ({
		page
	}) => {
		// The add-person form is filled in English, like every other spec's, before switching.
		await addPerson(page, 'Odile', surname());
		const personPage = new URL(page.url()).pathname;
		await chooseLanguage(page, 'Deutsch', /^Einstellungen$/);
		// A plain link, so no wait for the shell: `appReady` reads the English search button.
		await page.goto(personPage);

		const write = page
			.getByTestId('identity-actions')
			.getByRole('link', { name: 'Moment festhalten' });
		await expect(write).toBeVisible();
		await page.getByRole('link', { name: 'Tagebuch öffnen' }).click();
		await expect(page.getByRole('heading', { name: 'Tagebuch' })).toBeVisible();
	});
});
