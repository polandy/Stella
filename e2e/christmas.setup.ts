import { expect, test as setup } from '@playwright/test';
import { CHRISTMAS_AUTH_STATE_PATH } from './auth-state';

// Signs in on the Christmas server for the `christmas` project.
setup('signs in as the demo user on the Christmas server', async ({ page }) => {
	await page.goto('/login');
	await page.getByRole('button', { name: 'Sign in as demo user' }).click();
	await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
	await page.context().storageState({ path: CHRISTMAS_AUTH_STATE_PATH });
});
