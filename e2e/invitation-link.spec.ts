import { expect, test, type Page } from './test';

// An admin's single-use invitation link (docs/dev/02 §2.1): made on Members, used once by a signed-out person, revocable.

const PASSWORD = 'a-long-enough-password';

async function openMembers(page: Page): Promise<void> {
	await page.goto('/settings');
	await page.getByRole('link', { name: /^Members/ }).click();
	await expect(page.getByRole('heading', { name: 'Members', level: 1 })).toBeVisible();
}

/** Makes a link and returns its address; the field holds it only until the page is left. */
async function makeLink(page: Page): Promise<string> {
	await openMembers(page);
	await page.getByRole('button', { name: 'Create invitation link' }).click();
	const field = page.getByTestId('invite-link').getByRole('textbox');
	await expect(field).toBeVisible();
	return field.inputValue();
}

test('a signed-out person joins through the link, signed in and in the household; the link is then used', async ({
	page,
	browser
}) => {
	const url = await makeLink(page);
	expect(new URL(url).pathname).toMatch(/^\/invite\/.+/);

	const guest = await browser.newContext({ storageState: { cookies: [], origins: [] } });
	const joiner = await guest.newPage();
	await joiner.goto(url);
	await expect(joiner.getByRole('heading', { name: 'Join the household' })).toBeVisible();
	await joiner.getByLabel('Your name').fill('Invited Guest');
	await joiner.getByLabel('Email').fill('invited.guest@example.test');
	await joiner.getByLabel('Password').fill(PASSWORD);
	await joiner.getByRole('button', { name: 'Create account' }).click();
	await expect(joiner.getByRole('heading', { name: 'What happened?' })).toBeVisible();

	// The admin sees the new member, and the link is spent.
	await openMembers(page);
	await expect(
		page.getByTestId('members').locator('li', { hasText: 'Invited Guest' })
	).toBeVisible();

	const again = await browser.newContext({ storageState: { cookies: [], origins: [] } });
	const reuse = await again.newPage();
	await reuse.goto(url);
	await expect(reuse.getByTestId('invite-unusable')).toContainText(
		'This invitation has already been used.'
	);
	await guest.close();
	await again.close();
});

test('a revoked link reads as unknown and makes no account', async ({ page, browser }) => {
	const url = await makeLink(page);
	await page.reload();
	const open = page.getByTestId('open-invitations').locator('li').first();
	await open.getByRole('button', { name: 'Revoke' }).click();
	await expect(page.getByText('Invitation revoked')).toBeVisible();

	const guest = await browser.newContext({ storageState: { cookies: [], origins: [] } });
	const stranger = await guest.newPage();
	await stranger.goto(url);
	await expect(stranger.getByTestId('invite-unusable')).toBeVisible();
	await expect(stranger.getByRole('heading', { name: 'Join the household' })).toHaveCount(0);
	await guest.close();
});
