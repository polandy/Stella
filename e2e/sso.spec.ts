import type { Browser } from '@playwright/test';
import { expect, test, type Page } from './test';
import { appReady, signIn } from './app';
import { STUB_IDENTITIES, type StubIdentityKey } from './oidc';
import { AUTH_STATE_PATH } from './auth-state';
import { expectFitsWidth } from './width';

// The SSO sign-in (docs/dev/02 §2.1.2) against `oidc-stub.ts`; SSO off is unit-covered.

const PASSWORD = 'a-long-enough-password';
const LINKED_NOTICE =
	'You now sign in with SSO. Any old password, signed-in device, API token or calendar link of this account was removed.';
const SIZES = [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
];

/** A local account made through an admin's link. */
async function joinByInvitation(browser: Browser, name: string, email: string): Promise<void> {
	const asAdmin = await browser.newContext({ storageState: AUTH_STATE_PATH });
	const admin = await asAdmin.newPage();
	await admin.goto('/settings/members');
	await admin.getByRole('button', { name: 'Create invitation link' }).click();
	const url = await admin.getByTestId('invite-link').getByRole('textbox').inputValue();
	await asAdmin.close();

	const guest = await browser.newContext({ storageState: { cookies: [], origins: [] } });
	const joiner = await guest.newPage();
	await joiner.goto(url);
	await joiner.getByLabel('Your name').fill(name);
	await joiner.getByLabel('Email').fill(email);
	await joiner.getByLabel('Password').fill(PASSWORD);
	await joiner.getByRole('button', { name: 'Create account' }).click();
	await expect(joiner.getByRole('heading', { name: 'What happened?' })).toBeVisible();
	await guest.close();
}

async function signInWithSso(page: Page, who: StubIdentityKey): Promise<void> {
	await page.goto('/login');
	await page.getByRole('link', { name: 'Sign in with SSO' }).click();
	await expect(page.getByRole('heading', { name: 'Sign in as' })).toBeVisible();
	await page.getByRole('link', { name: STUB_IDENTITIES[who].name }).click();
}

test.describe('a visitor', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test('signs in through the provider as the member their email links to, and the notice fits every width', async ({
		page,
		browser
	}) => {
		const { name, email } = STUB_IDENTITIES.linked;
		await joinByInvitation(browser, name, email);

		await signInWithSso(page, 'linked');
		await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
		await appReady(page);
		const notice = page.getByTestId('toast-notice');
		await expect(notice).toContainText(LINKED_NOTICE);
		await expect(notice.getByRole('link', { name: 'Settings' })).toHaveAttribute(
			'href',
			'/settings'
		);
		// The window stands still under the pointer, so the notice is there at every width.
		await notice.hover();
		for (const size of SIZES) {
			await page.setViewportSize(size);
			await expect(notice).toBeInViewport({ ratio: 1 });
			await expectFitsWidth(page);
		}

		// A member, not the demo admin, so an admin page refuses the account.
		const response = await page.goto('/settings/import');
		expect(response?.status()).toBe(403);
		await expect(page.getByText('Only an admin can do this.')).toBeVisible();
	});

	test('outside the allowed groups is turned away with the reason', async ({ page }) => {
		await signInWithSso(page, 'outsider');
		await expect(page).toHaveURL(/\/login\?error=/);
		await expect(page.getByText('Your account is not permitted to sign in here.')).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
	});
});

test('a member who goes through the provider again keeps their own session', async ({ page }) => {
	await signIn(page);

	await page.goto('/login/sso');
	await page.getByRole('link', { name: STUB_IDENTITIES.linked.name }).click();
	await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();

	// Still the demo admin, not the provider's person: the callback never swaps a session that is already there.
	const response = await page.goto('/settings/import');
	expect(response?.status()).toBe(200);
	await expect(page.getByRole('heading', { name: 'Import people' })).toBeVisible();
});
