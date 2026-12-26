import { expect, test, type Page } from './test';
import { appReady, signIn } from './app';
import { atPhoneLooks, expectFitsWidth } from './width';

// Saying who a moment is about without an @ (docs/dev/02 §2.22.1), with demo people.

const PHONE = { width: 412, height: 915 };
const DESKTOP = { width: 1280, height: 720 };

const composer = (page: Page) => page.locator('form:has([data-moment-body])');
const field = (page: Page) => page.locator('[data-moment-body]');
const line = (page: Page) => page.locator('[data-anchor]');
const save = (page: Page) => page.getByTestId('composer-save');
const suggestion = (page: Page, name: string) =>
	page.getByRole('button', { name: `Add ${name} to the moment` });

async function openHome(page: Page, size: { width: number; height: number }): Promise<void> {
	await page.setViewportSize(size);
	await page.goto(size.width < 768 ? '/?compose' : '/');
	await expect(field(page)).toBeVisible();
	await appReady(page);
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

for (const [layout, size] of [
	['phone', PHONE],
	['desktop', DESKTOP]
] as const) {
	test(`${layout}: a name in the sentence is offered, and a tap makes it saveable`, async ({
		page
	}) => {
		await openHome(page, size);
		const text = `Corinne brought a ${layout} plum cake`;
		await field(page).pressSequentially(text);
		await expect(line(page)).toContainText('About');
		await expect(save(page)).toBeDisabled();
		await expect(page.getByTestId('save-hint')).toHaveText('Say who it is about');

		await suggestion(page, 'Corinne Keller').click();
		await expect(suggestion(page, 'Corinne Keller')).toHaveCount(0);
		await expect(page.getByText('Goes to Corinne Keller’s journal')).toBeVisible();
		await expect(save(page)).toBeEnabled();

		// The chip comes off again, and the offer is back.
		await composer(page).getByRole('button', { name: 'Remove Corinne Keller' }).click();
		await expect(save(page)).toBeDisabled();
		await suggestion(page, 'Corinne Keller').click();
		await save(page).click();

		const moment = page.locator('article', { hasText: text });
		await expect(moment.getByRole('link', { name: 'Corinne Keller' }).first()).toBeVisible();
	});

	test(`${layout}: with no known name, + Person opens the picker`, async ({ page }) => {
		await openHome(page, size);
		await field(page).pressSequentially('a quiet afternoon');
		await expect(line(page)).toContainText('nobody yet');
		await expect(page.getByTestId('save-hint')).toHaveText('Say who it is about');

		await page.getByRole('button', { name: 'Add someone this moment is about' }).click();
		await expect(page.getByTestId('person-search-listbox')).toBeVisible();
		await page.getByRole('option', { name: 'Corinne Keller' }).click();
		await expect(line(page)).toContainText('Corinne Keller');
		await expect(line(page)).not.toContainText('nobody yet');
		await expect(save(page)).toBeEnabled();
	});
}

test('the line waits for the composer to be used', async ({ page }) => {
	await openHome(page, DESKTOP);
	await expect(line(page)).toHaveCount(0);
	// A button of the bar brings no line, which would move it from under the pointer.
	await page.getByRole('button', { name: 'Add photos' }).click();
	await expect(page.getByRole('menuitem', { name: 'From this device' })).toBeVisible();
	await expect(line(page)).toHaveCount(0);
	await page.keyboard.press('Escape');
	await field(page).click();
	await expect(line(page)).toContainText('nobody yet');
	await page.getByRole('heading').first().click();
	await expect(line(page)).toHaveCount(0);
});

test('three suggestions fit every width, light and dark', async ({ page }) => {
	await openHome(page, PHONE);
	await field(page).pressSequentially('Corinne, Rosa and Nadia went swimming');
	await expect(page.locator('[data-suggestion]')).toHaveCount(3);

	await atPhoneLooks(page, async () => {
		await expect(page.locator('[data-suggestion]')).toHaveCount(3);
		for (const chip of await page.locator('[data-suggestion]').all())
			await expect(chip).toBeInViewport({ ratio: 1 });
	});
	for (const size of [
		{ width: 360, height: 800 },
		{ width: 390, height: 844 },
		{ width: 1194, height: 834 }
	]) {
		await page.setViewportSize(size);
		await expect(page.locator('[data-suggestion]')).toHaveCount(3);
		await expectFitsWidth(page);
	}
});
