import { expect, test } from './test';
import { signIn } from './app';

// The small body cap for a request without a session, and its exemption for a token (docs/dev/07 §7.4).

const TOO_LARGE = 413;
const BIG = 'x'.repeat(70 * 1024);

test('refuses an oversized anonymous POST but lets a bearer-token upload of that size through', async ({
	page,
	browser,
	baseURL
}) => {
	await signIn(page);
	await page.goto('/settings');
	await page.getByRole('link', { name: /API tokens/ }).click();
	await page.getByLabel('What is it for?').fill('Okafor body cap check');
	await page.getByRole('button', { name: 'Create token' }).click();
	const token = (await page.getByTestId('new-token').locator('code').first().textContent()) ?? '';

	const anonymous = await browser.newContext({ baseURL, storageState: undefined });
	try {
		const refused = await anonymous.request.post('/login', {
			headers: {
				'content-type': 'application/x-www-form-urlencoded',
				origin: new URL(baseURL ?? '').origin
			},
			data: `email=a%40b.test&password=${BIG}`
		});
		expect(refused.status()).toBe(TOO_LARGE);

		// An enhanced form is sent to sign in instead, so it keeps its text (docs/dev/02 §2.1).
		const action = await anonymous.request.post('/login', {
			headers: {
				'content-type': 'application/x-www-form-urlencoded',
				origin: new URL(baseURL ?? '').origin,
				'x-sveltekit-action': 'true'
			},
			data: `email=a%40b.test&password=${BIG}`
		});
		expect(await action.json()).toEqual({ type: 'redirect', status: 302, location: '/login' });
	} finally {
		await anonymous.close();
	}

	const allowed = await page.request.post('/api/v1/import?dryRun=true', {
		headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
		data: JSON.stringify({ people: [], padding: BIG })
	});
	expect(allowed.status()).not.toBe(TOO_LARGE);
});
