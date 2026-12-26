import { expect, test } from './test';
import { appReady, pickPerson, signIn } from './app';

test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });

test('shots', async ({ page }) => {
	await signIn(page);
	await page.goto('/?compose');
	await appReady(page);
	const chips = page.getByTestId('quick-forms');
	const form = page.getByTestId('quick-form');
	const both = async (name: string) => {
		for (const colorScheme of ['light', 'dark'] as const) {
			await page.emulateMedia({ colorScheme });
			await page.screenshot({ path: `shots/${name}-${colorScheme}.png` });
		}
	};
	await expect(chips).toBeVisible();
	await both('row');
	await chips.getByRole('button', { name: 'Gift idea' }).click();
	await pickPerson(form.getByRole('combobox', { name: 'For whom' }), 'Noah Brunner');
	await form.getByLabel('What?').fill('A cast-iron teapot');
	await both('gift');
	await form.getByRole('button', { name: 'Cancel' }).click();
	await chips.getByRole('button', { name: 'To-do' }).click();
	await form.getByRole('button', { name: 'Save to-do' }).click();
	await expect(form.getByRole('alert')).toBeVisible();
	await both('todo-error');
});
