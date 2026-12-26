import { expect, test } from './test';
import { appReady, pickPerson, signIn } from './app';

test.use({ viewport: { width: 412, height: 915 } });

test('screenshots of the short forms', async ({ page }) => {
	await signIn(page);
	await page.goto('/');
	await appReady(page);
	await page.locator('nav').getByRole('link', { name: 'Write a moment' }).click();
	const row = page.getByTestId('quick-forms');
	await expect(row).toBeVisible();
	const shot = async (name: string) => {
		for (const colorScheme of ['light', 'dark'] as const) {
			await page.emulateMedia({ colorScheme });
			await page.screenshot({ path: `shots/${name}-${colorScheme}.png`, animations: 'disabled' });
		}
	};
	await shot('row');
	const form = page.getByTestId('quick-form');
	await row.getByRole('button', { name: 'Gift idea' }).click();
	await pickPerson(form.getByRole('combobox', { name: 'For whom' }), 'Noah Brunner');
	await form.getByLabel('What?').fill('A cast-iron teapot');
	await shot('gift');
	await form.getByRole('button', { name: 'Cancel' }).click();
	await row.getByRole('button', { name: 'To-do' }).click();
	await form.getByRole('button', { name: 'Save to-do' }).click();
	await expect(form.getByRole('alert')).toBeVisible();
	await shot('todo-error');
});
