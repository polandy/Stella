import { expect, test, type Page } from './test';
import { addPerson, appReady, signIn } from './app';

// Accents never matter in the person search, either way round (docs/dev/02 §2.9).

const PIXEL_9_PRO = { width: 412, height: 915 };

test.describe('on a phone', () => {
	test.use({ viewport: PIXEL_9_PRO, hasTouch: true });

	test.beforeEach(async ({ page }) => {
		await signIn(page);
	});

	const findOnHome = async (page: Page, query: string) => {
		await page.goto('/');
		await appReady(page);
		await page.getByRole('combobox', { name: 'Find a person…' }).pressSequentially(query);
	};

	test('a plain query finds an accented name', async ({ page }) => {
		await addPerson(page, 'Aurélien', 'Quintavalle');

		await findOnHome(page, 'aurelien quint');

		await expect(page.getByRole('option', { name: /^Aurélien Quintavalle/ })).toBeVisible();
	});

	test('an accented query finds a plain name', async ({ page }) => {
		await addPerson(page, 'Noemie', 'Brissaut');

		await findOnHome(page, 'noémie briss');

		await expect(page.getByRole('option', { name: /^Noemie Brissaut/ })).toBeVisible();
	});
});
