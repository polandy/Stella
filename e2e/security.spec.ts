import { expect, test } from './test';
import { STUB_ISSUER } from './oidc';

// The security baseline a browser receives (docs/dev/04 §4.7): the CSP, and a setup form shut once a household exists.

/** Stella's origin, WebAssembly for the barcode reader and one nonce, nothing else. */
const SCRIPT_SRC = /(?:^|; )script-src 'self' 'wasm-unsafe-eval' 'nonce-([^' ]+)'(?:;|$)/;

// A visitor, not the suite's signed-in member: both checks are about what a stranger meets.
test.use({ storageState: { cookies: [], origins: [] } });

test('a page runs only scripts carrying its own nonce, and forms post only home', async ({
	page
}) => {
	const response = await page.goto('/login');
	const csp = response?.headers()['content-security-policy'] ?? '';

	// The whole directive: a further source, `unsafe-eval` or `unsafe-inline` fails here.
	const nonce = SCRIPT_SRC.exec(csp)?.[1];
	expect(nonce, csp).toBeTruthy();
	expect(csp).not.toMatch(/script-src-(elem|attr)/);
	expect(csp).toContain("frame-ancestors 'none'");
	expect(csp).toContain("object-src 'none'");
	// Sign-out may hand over to the suite's identity provider (`oidc-stub.ts`), and to nowhere else.
	expect(csp.endsWith(`form-action 'self' ${STUB_ISSUER}`), csp).toBe(true);

	// Every inline script on the page is the one the policy lets run.
	const scripts = page.locator('script:not([src])');
	expect(await scripts.count()).toBeGreaterThan(0);
	for (const script of await scripts.all()) {
		expect(await script.evaluate((el: HTMLScriptElement) => el.nonce)).toBe(nonce);
	}
});

test('setup refuses an overlong password, and a second household outright', async ({ page }) => {
	await page.goto('/login');
	const origin = new URL(page.url()).origin;
	// The form is gone after sign-up and a page would redirect, so the action is asked directly and answers in JSON.
	const setup = async (password: string) => {
		const response = await page.request.post('/setup', {
			form: { householdName: 'Intruders', name: 'Mallory', email: 'm@example.test', password },
			headers: { origin }
		});
		return (await response.json()) as { type: string; status: number; data: string };
	};

	const overlong = await setup('x'.repeat(129));
	expect(overlong).toMatchObject({ type: 'failure', status: 400 });
	expect(overlong.data).toContain('Use at most 128 characters.');

	const second = await setup('a-good-password');
	expect(second).toMatchObject({ type: 'failure', status: 409 });
	expect(second.data).toContain('Setup has already been completed.');
});
