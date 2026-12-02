import { expect, test as setup } from '@playwright/test';
import { AUTH_STATE_PATH } from './auth-state';

// Signs in once for the whole suite; `auth.spec.ts` covers the sign-in screen and opts out of this state.
setup('signs in as the demo user for the rest of the suite', async ({ page }) => {
	await page.goto('/login');
	await page.getByRole('button', { name: 'Sign in as demo user' }).click();
	await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
	await page.context().storageState({ path: AUTH_STATE_PATH });
});
