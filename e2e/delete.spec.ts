import { expect, test, type Page } from './test';
import { addPerson, mention, openPerson, recordAction, signIn } from './app';

// Deleting a person (docs/dev/02 §2.2) on an invented one; a member's refusal is `admin-refusal.spec.ts`.

const WHO = 'Ophelia Trask';
const WHO_WITH_MOMENT = 'Perpetua Brandt';

/** The first of the two steps: the ⋯ menu's entry, which only opens the confirm step. */
const askToDelete = (page: Page) => recordAction(page, 'Delete for good');

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('asks a second time, and the first click alone deletes nothing', async ({ page }) => {
	await addPerson(page, 'Ophelia', 'Trask');

	await askToDelete(page);
	await expect(page.getByRole('button', { name: `Delete ${WHO}` })).toBeVisible();

	// Still there: the disclosure only says what would happen.
	await page.reload();
	await expect(page.getByRole('heading', { name: WHO })).toBeVisible();

	// And it can be taken back without deleting anything.
	await askToDelete(page);
	await page.getByRole('button', { name: 'Keep them' }).click();
	await expect(page.getByRole('button', { name: `Delete ${WHO}` })).toHaveCount(0);
	await expect(page.getByRole('heading', { name: WHO })).toBeVisible();
});

test('takes the person and everything written about them, and tells the household', async ({
	page
}) => {
	await addPerson(page, 'Perpetua', 'Brandt');
	await page.getByRole('link', { name: 'Home' }).first().click();
	// A moment about them, so there is something of theirs in the stream to lose.
	await page.getByLabel('What happened?').pressSequentially('walked the dog with ');
	await mention(page, 'Perpetua', new RegExp(WHO_WITH_MOMENT));
	await page.getByRole('button', { name: /^Save/ }).click();
	await expect(page.locator('article').first()).toContainText('walked the dog with');

	await openPerson(page, new RegExp(WHO_WITH_MOMENT));
	await askToDelete(page);
	await page.getByRole('button', { name: `Delete ${WHO_WITH_MOMENT}` }).click();

	// Gone from the directory it lands on, and from the search.
	await expect(page.getByRole('heading', { name: 'People' })).toBeVisible();
	await expect(page.getByTestId('people-directory')).not.toContainText(WHO_WITH_MOMENT);
	await page.keyboard.press('Control+k');
	const palette = page.getByRole('dialog', { name: 'Jump to' });
	await page.keyboard.type('Perpetua');
	await expect(palette.getByRole('option', { name: new RegExp(WHO_WITH_MOMENT) })).toHaveCount(0);
	await page.keyboard.press('Escape');

	// The moment went with them — and the household is told, which is the only trace left.
	await page.getByRole('link', { name: 'Home' }).first().click();
	await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
	await expect(page.locator('ol')).not.toContainText('walked the dog with');
	await expect(
		page.locator('article').filter({ hasText: `removed ${WHO_WITH_MOMENT}` })
	).toHaveCount(1);
});
