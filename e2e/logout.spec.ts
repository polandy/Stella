import { expect, test, type Page } from '@playwright/test';

// Signing out (docs/dev/02 §2.1), on its own session; Authelia has no end-session endpoint and a browser cannot tell a revoked session, so `session.test.ts` holds that.

test.use({ storageState: { cookies: [], origins: [] } });

async function signInAsDemo(page: Page): Promise<void> {
	await page.goto('/login');
	await page.getByRole('button', { name: 'Sign in as demo user' }).click();
	await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
}

async function signOut(page: Page): Promise<void> {
	// Scoped to the account menu: the stream renders author names too.
	const accountMenu = page.locator('details', { hasText: 'Sign out' });
	await accountMenu.locator('summary').click();
	await accountMenu.getByRole('button', { name: 'Sign out' }).click();
}

test('signing out returns to the sign-in page and locks the app behind it', async ({ page }) => {
	await signInAsDemo(page);

	// The positive control: without it, a redirect to /login would pass on a build where signing in never worked.
	await page.goto('/contacts');
	await expect(page.getByRole('heading', { name: 'People' })).toBeVisible();

	await page.goto('/');
	await signOut(page);

	await expect(page).toHaveURL(/\/login\?signedOut=1$/);
	await expect(page.getByText('You have been signed out.')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();

	// Out of reach even when a guarded page is asked for directly.
	await page.goto('/contacts');
	await expect(page).toHaveURL(/\/login/);
	await expect(page.getByRole('heading', { name: 'People' })).toBeHidden();
});

test('signing in again after signing out works', async ({ page }) => {
	await signInAsDemo(page);
	await page.goto('/');
	await signOut(page);
	await expect(page).toHaveURL(/\/login\?signedOut=1$/);

	// The stale cookie is cleared too, so nothing blocks the next sign-in.
	await signInAsDemo(page);
	await expect(page).toHaveURL(/\/$/);
});
