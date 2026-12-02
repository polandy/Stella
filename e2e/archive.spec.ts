import { expect, test, type Page } from '@playwright/test';
import { appReady, mention, openPerson, recordAction, signIn } from './app';

// Archiving (docs/dev/02 §2.2); this file runs first, so every case restores within itself, on Franziska Widmer whom no other spec names.

const WHO = 'Franziska Widmer';

async function openPeople(page: Page): Promise<void> {
	await page.getByRole('link', { name: 'People' }).first().click();
	await expect(page.getByRole('heading', { name: /^(People|Archived people)$/ })).toBeVisible();
	await appReady(page);
}

// Through the chip: the directory no longer holds them, so `openPerson` cannot be used.
async function openArchivedPerson(page: Page, name: string): Promise<void> {
	await page.getByRole('link', { name: 'People' }).first().click();
	await page.getByRole('link', { name: /^Archived \(\d+\)$/ }).click();
	await page
		.getByRole('link', { name: new RegExp(name) })
		.first()
		.click();
	await expect(page.getByTestId('archived-marker')).toBeVisible();
	await appReady(page);
}

/** Archives the person whose page is open, and waits for their header to say so. */
async function archiveOpenPerson(page: Page): Promise<void> {
	await recordAction(page, 'Archive');
	await page.getByRole('button', { name: 'Archive this person' }).click();
	await expect(page.getByTestId('archived-marker')).toBeVisible();
}

/** Brings them back, so the rest of the suite meets the household it expects. */
async function restoreOpenPerson(page: Page): Promise<void> {
	await recordAction(page, 'Bring back into the lists');
	await page.getByRole('button', { name: 'Bring back into the lists' }).click();
	await expect(page.getByTestId('archived-marker')).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('takes an archived person out of the directory and the search, and back in again', async ({
	page
}) => {
	await openPerson(page, new RegExp(WHO));
	await archiveOpenPerson(page);

	await openPeople(page);
	await expect(page.getByTestId('people-directory')).not.toContainText(WHO);

	// Search is its own read and must agree with the directory.
	await page.keyboard.press('Control+k');
	const palette = page.getByRole('dialog', { name: 'Jump to' });
	await expect(palette).toBeVisible();
	await page.keyboard.type('Widmer');
	await expect(palette.getByRole('option', { name: /Thomas Widmer/ })).toBeVisible();
	await expect(palette.getByRole('option', { name: new RegExp(WHO) })).toHaveCount(0);
	await page.keyboard.press('Escape');

	// The way back: the chip counts them and lists them.
	await page.getByRole('link', { name: /^Archived \(\d+\)$/ }).click();
	await expect(page.getByTestId('people-directory')).toContainText(WHO);

	await page
		.getByRole('link', { name: new RegExp(WHO) })
		.first()
		.click();
	await restoreOpenPerson(page);

	await openPeople(page);
	// positive control: the directory shows them again, so the first assertion meant something.
	await expect(page.getByTestId('people-directory')).toContainText(WHO);
});

test('keeps an archived person in the family, only out of the lists', async ({ page }) => {
	await openPerson(page, new RegExp(WHO));
	await archiveOpenPerson(page);

	// Their own page is untouched — it is where they are brought back from.
	await expect(page.locator('#section-relationships')).toContainText('Thomas Widmer');

	// Kinship is worked out through people, so they stay linked (docs/dev/04 §4.9); the map is a canvas (docs/dev/05 §5.8), so the list is read.
	await openPerson(page, /Thomas Widmer/);
	await expect(page.locator('#section-relationships')).toContainText(WHO);

	await openArchivedPerson(page, WHO);
	await restoreOpenPerson(page);
});

test('keeps their name in something already written about them', async ({ page }) => {
	// A moment naming both Widmers: Thomas anchors it, Franziska rides along as a mention.
	await page.getByLabel('What happened?').pressSequentially('Walked the Aare with ');
	await mention(page, 'Thomas', /Thomas Widmer/);
	await page.getByLabel('What happened?').pressSequentially('and ');
	await mention(page, 'Franziska', new RegExp(WHO));
	await page.getByRole('button', { name: /^Save/ }).click();
	// `a.mention` is the chip inside the sentence; the footer lists her separately.
	await expect(page.locator('article').first().locator('a.mention', { hasText: WHO })).toHaveCount(
		1
	);

	await openPerson(page, new RegExp(WHO));
	await archiveOpenPerson(page);

	// Archiving empties pickers, not sentences: the chip still reads her name, not "@unknown" (docs/dev/02 §2.2).
	await page.getByRole('link', { name: 'Home' }).first().click();
	const moment = page.locator('article').filter({ hasText: 'Walked the Aare' }).first();
	await expect(moment.locator('a.mention', { hasText: WHO })).toHaveCount(1);
	await expect(moment).not.toContainText('@unknown');

	await openArchivedPerson(page, WHO);
	await restoreOpenPerson(page);
});

test('stops suggesting an archived person when a new one is added', async ({ page }) => {
	await openPerson(page, new RegExp(WHO));
	await archiveOpenPerson(page);

	// The duplicate/relative hint reads its own list of candidates (docs/dev/02 §2.2.1).
	await page.goto('/contacts/new');
	await page.getByLabel('Last name').fill('Widmer');
	await page.getByLabel('Last name').blur();
	const suggestions = page.getByTestId('name-suggestions');
	await expect(suggestions).toContainText('Thomas Widmer');
	await expect(suggestions).not.toContainText(WHO);

	await openArchivedPerson(page, WHO);
	await restoreOpenPerson(page);
});
