import { expect, test } from '@playwright/test';
import { openPerson, signIn } from './app';

// Where a card's add-form opens and where the cursor goes (docs/dev/05 §5.7): it once rendered below a dozen relationships, far from its button.

test.beforeEach(async ({ page }) => {
	await signIn(page);
	await openPerson(page, /Lena Brunner/);
});

const RELATIONSHIP_FORM = 'form[action="?/addRelationship"]';

test('opens the add-relationship form under the header and above the list, cursor inside', async ({
	page
}) => {
	const panel = page.locator('#section-relationships');
	const firstRow = panel.locator('li').first();
	await expect(firstRow).toBeVisible();

	await panel.getByRole('button', { name: 'Add relationship' }).click();

	const form = panel.locator(RELATIONSHIP_FORM);
	await expect(form).toBeVisible();
	// The form sits above the relationships rather than after them.
	expect((await form.boundingBox())!.y).toBeLessThan((await firstRow.boundingBox())!.y);

	// And it opens ready to type — the first control that can hold a cursor, not the button.
	await expect(form.locator('select[name="typeChoice"]')).toBeFocused();
});

test('Escape closes the form and hands the cursor back to the button that opened it', async ({
	page
}) => {
	const panel = page.locator('#section-relationships');
	const add = panel.getByRole('button', { name: 'Add relationship' });
	await add.click();
	await expect(panel.locator(RELATIONSHIP_FORM)).toBeVisible();

	await page.keyboard.press('Escape');

	await expect(panel.locator(RELATIONSHIP_FORM)).toHaveCount(0);
	await expect(add).toBeFocused();
});

test('dismissing the person picker keeps the half-filled form it sits in', async ({ page }) => {
	const panel = page.locator('#section-relationships');
	await panel.getByRole('button', { name: 'Add relationship' }).click();
	const form = panel.locator(RELATIONSHIP_FORM);

	const description = form.getByPlaceholder('met through Peter at the ski course');
	await description.fill('rowing club');
	const picker = form.getByLabel('Person');
	await picker.click();
	await picker.fill('Vreni Zbinden');
	await expect(
		page.getByTestId('person-search-listbox').getByRole('option', { name: /Vreni Zbinden/ })
	).toBeVisible();

	await page.keyboard.press('Escape');

	// The list goes; the form and what was typed into it stay.
	await expect(
		page.getByTestId('person-search-listbox').getByRole('option', { name: /Vreni Zbinden/ })
	).toHaveCount(0);
	await expect(form).toBeVisible();
	await expect(description).toHaveValue('rowing club');
});
