import { expect, test, type Page } from './test';
import { appReady, openPerson, signIn } from './app';
import { expectFitsWidth } from './width';

// The linked Nextcloud book (docs/dev/02 §2.16.3), an in-memory book living as long as the server: the only spec answering its review, once per server, reading end state not counts.

const DRIFT_EMAIL = 'markus@familie-brunner.ch';
/** The phone, phone and tablet widths every touched route is checked at. */
const WIDTHS = [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
] as const;

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

const panel = (page: Page) => page.getByTestId('nextcloud-panel');

async function syncNow(page: Page): Promise<void> {
	await page.goto('/settings/import');
	await appReady(page);
	await panel(page).getByRole('button', { name: 'Sync now' }).click();
	await expect(panel(page)).toContainText(/Synced: \d+ written to Nextcloud/);
}

test('a linked card comes back: the new email is added, the other birthday waits for an answer', async ({
	page
}) => {
	await syncNow(page);
	await expect(page.getByTestId('nextcloud-new-cards')).toContainText(/new cards? to review/);

	// Markus is the same person; Thomas (already answered) and Petra are skipped.
	await panel(page).getByRole('button', { name: 'Review' }).click();
	const review = page.getByTestId('contact-review');
	await expect(review).toContainText('contacts in the Nextcloud address book.');
	const cardOf = (name: string) => page.getByTestId('review-card').filter({ hasText: name });
	await cardOf('Thomas Widmer').getByRole('button', { name: 'Skip', exact: true }).click();
	await cardOf('Markus Brunner').getByRole('button', { name: 'Same person' }).click();
	await page.getByRole('button', { name: 'Skip the rest' }).click();
	await page.getByRole('button', { name: 'Import 3 answers' }).click();
	await expect(page.getByTestId('import-done')).toContainText('1 completed, 0 new, 2 skipped');

	// Out to the book, then back in with the phone's change.
	await syncNow(page);
	await syncNow(page);

	await openPerson(page, /Markus Brunner/);
	await expect(page.getByText(DRIFT_EMAIL)).toBeVisible();
	// Stella keeps its side until someone answers.
	await expect(page.locator('[data-fact="birthday"]')).toContainText('14 March 1983');

	await page.goto('/settings');
	await appReady(page);
	await expect(page.getByTestId('nextcloud-conflicts-count')).toHaveText('1');
	await page.getByRole('link', { name: /^Nextcloud differences/ }).click();
	const row = page.getByTestId('nextcloud-conflicts').getByRole('listitem').filter({
		hasText: 'Markus Brunner'
	});
	await expect(row).toContainText('Birthday differs');
	await expect(row.getByRole('button', { name: /Keep Stella’s/ })).toContainText('14 March 1983');
	await expect(row.getByRole('button', { name: /Take the card’s/ })).toContainText('15 March 1983');

	// A refused answer shows on the page's error line and the row stays: asked as a photo, nothing waits.
	const kind = row.locator('input[name="kind"]');
	await kind.evaluate((el) => ((el as HTMLInputElement).value = 'photo'));
	await row.getByRole('button', { name: /Take the card’s/ }).click();
	await expect(page.getByText('That difference is no longer waiting.')).toBeVisible();
	await expect(row).toContainText('Birthday differs');
	await kind.evaluate((el) => ((el as HTMLInputElement).value = 'birthday'));
	const viewport = page.viewportSize();
	for (const size of WIDTHS) {
		await page.setViewportSize(size);
		await expectFitsWidth(page);
		await page.screenshot({ path: test.info().outputPath(`conflicts-${size.width}.png`) });
	}
	if (viewport) await page.setViewportSize(viewport);

	await row.getByRole('button', { name: /Keep Stella’s/ }).click();
	await expect(page.getByText('Nothing to answer')).toBeVisible();

	await page.goto('/settings');
	await appReady(page);
	await expect(page.getByTestId('nextcloud-conflicts-count')).toHaveCount(0);
	await openPerson(page, /Markus Brunner/);
	await expect(page.locator('[data-fact="birthday"]')).toContainText('14 March 1983');
});
