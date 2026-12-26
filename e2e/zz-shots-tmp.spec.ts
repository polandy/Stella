import { expect, test } from './test';
import { appReady, signIn } from './app';

test('screenshots of the people line at 412 px', async ({ page }) => {
	await signIn(page);
	await page.setViewportSize({ width: 412, height: 915 });
	await page.goto('/?compose');
	await expect(page.locator('[data-moment-body]')).toBeVisible();
	await appReady(page);
	await page
		.locator('[data-moment-body]')
		.pressSequentially('Corinne, Rosa and Nadia went swimming');
	await expect(page.locator('[data-suggestion]')).toHaveCount(3);
	for (const colorScheme of ['light', 'dark'] as const) {
		await page.emulateMedia({ colorScheme });
		await page.screenshot({ path: `shots/about-412-${colorScheme}.png`, animations: 'disabled' });
	}
});
