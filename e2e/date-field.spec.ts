import { expect, test, type Locator, type Page } from '@playwright/test';
import { signIn } from './app';

// Dates in Stella's language (docs/dev/05 §5.7, docs/dev/02 §2.13.1); the browser is en-US, so only the app's own locale explains the order asserted.

/** The three segments of a date field, in the order they are written on screen. */
function segments(group: Locator): Locator {
	return group.locator('input:not([type=hidden]), select');
}

/** Opens the quick-add page with its optional details showing. */
async function openQuickAdd(page: Page, more: string): Promise<void> {
	await page.goto('/contacts/new');
	await page.getByText(more).click();
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('writes the day first, where the browser would have written the month', async ({ page }) => {
	await openQuickAdd(page, 'More — nickname, birthday');
	const birthday = page.getByRole('group', { name: 'Birthday' });

	// en-GB is day, month, year; the en-US browser would put the month first.
	const labels = await segments(birthday).evaluateAll((els) =>
		els.map((el) => el.getAttribute('aria-label'))
	);
	expect(labels).toEqual(['Day', 'Month', 'Year', 'Age']);
});

test.describe('read in German', () => {
	// The language lives in the shared profile and the suite asserts English, so it is handed back.
	test.afterEach(async ({ page }) => {
		await page.goto('/settings');
		await page.getByRole('button', { name: 'English' }).click();
		await expect(page.getByRole('heading', { name: /^Settings$/ })).toBeVisible();
	});

	test('names the months in the language Stella is being read in', async ({ page }) => {
		await page.goto('/settings');
		await page.getByRole('button', { name: 'Deutsch' }).click();
		await expect(page.getByRole('heading', { name: /^Einstellungen$/ })).toBeVisible();

		await openQuickAdd(page, 'Mehr – Spitzname, Geburtstag');
		const birthday = page.getByRole('group', { name: 'Geburtstag' });

		const labels = await segments(birthday).evaluateAll((els) =>
			els.map((el) => el.getAttribute('aria-label'))
		);
		expect(labels).toEqual(['Tag', 'Monat', 'Jahr', 'Alter']);
		// The month is a named choice, and the names are German — not the browser's English.
		await expect(birthday.getByLabel('Monat', { exact: true }).getByRole('option')).toContainText([
			'Monat…',
			'Januar'
		]);
	});
});

test('keeps a birthday whose year nobody knows, and never invents one', async ({ page }) => {
	await openQuickAdd(page, 'More — nickname, birthday');
	await page.getByLabel('First name').fill('Miro');
	await page.getByLabel('Last name').fill('Stalder-Amrein');

	const birthday = page.getByRole('group', { name: 'Birthday' });
	await birthday.getByLabel('Day', { exact: true }).fill('29');
	await birthday.getByLabel('Month', { exact: true }).selectOption('2');
	// No year: a real day in some years, which is why the year may be left out rather than guessed.

	await page.getByRole('button', { name: 'Add person' }).click();
	await expect(page.getByRole('heading', { name: 'Miro Stalder-Amrein' })).toBeVisible();
	// The day is there — that is the positive signal — and no year has been invented beside it.
	await expect(page.getByText('29 February', { exact: false })).toBeVisible();
	await expect(page.getByText(/29 February \d{4}/)).toHaveCount(0);
});

test('refuses a day the calendar does not have, and will not submit it', async ({ page }) => {
	await openQuickAdd(page, 'More — nickname, birthday');
	await page.getByLabel('First name').fill('Annigna');
	await page.getByLabel('Last name').fill('Caviezel');

	const birthday = page.getByRole('group', { name: 'Birthday' });
	await birthday.getByLabel('Day', { exact: true }).fill('30');
	await birthday.getByLabel('Month', { exact: true }).selectOption('2');
	await birthday.getByLabel('Year', { exact: true }).fill('1987');

	await expect(page.getByText('There is no such day in the calendar.')).toBeVisible();

	// Refused by the field before sending; without this the case would stay green on a server-side rejection.
	const refused = await birthday
		.getByLabel('Day', { exact: true })
		.evaluate((el: HTMLInputElement) => el.checkValidity());
	expect(refused).toBe(false);

	await page.getByRole('button', { name: 'Add person' }).click();
	await expect(page.getByRole('heading', { name: 'Add a person' })).toBeVisible();
	await page.goto('/contacts');
	await expect(page.getByRole('link', { name: 'Annigna Caviezel' })).toHaveCount(0);
});

test('refuses a half-filled date rather than quietly storing nothing', async ({ page }) => {
	await openQuickAdd(page, 'More — nickname, birthday');
	const birthday = page.getByRole('group', { name: 'Birthday' });

	await birthday.getByLabel('Day', { exact: true }).fill('24');
	await birthday.getByLabel('Month', { exact: true }).selectOption('12');
	// The positive half: the year-less day is what gets posted.
	await expect(page.getByText('Fill in the whole date, or clear it.')).toHaveCount(0);
	await expect(page.locator('input[name=birthDate]')).toHaveValue('--12-24');

	// A day with no month, though, is not a date in any reading of it.
	await birthday.getByLabel('Month', { exact: true }).selectOption('');
	await expect(page.getByText('Fill in the whole date, or clear it.')).toBeVisible();
	await expect(page.locator('input[name=birthDate]')).toHaveValue('');
});

test('takes an age alone as an estimate, and a day typed makes it a date again', async ({
	page
}) => {
	await openQuickAdd(page, 'More — nickname, birthday');
	const birthday = page.getByRole('group', { name: 'Birthday' });
	await birthday.getByLabel('Age', { exact: true }).fill('34');
	const estimate = page.getByTestId('date-estimate');
	await expect(estimate).toContainText('Birthday unknown – about 34 years');
	await expect(page.locator('input[name=birthYearEstimate]')).not.toHaveValue('');
	await expect(page.locator('input[name=birthDate]')).toHaveValue('');

	await birthday.getByLabel('Day', { exact: true }).fill('14');
	await birthday.getByLabel('Month', { exact: true }).selectOption('3');
	await expect(estimate).toHaveCount(0);
	await expect(page.locator('input[name=birthYearEstimate]')).toHaveValue('');
	await expect(page.locator('input[name=birthDate]')).toHaveValue(/^\d{4}-03-14$/);
});
