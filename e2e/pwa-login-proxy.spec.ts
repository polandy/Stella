import { expect, test, type Page } from './test';
import { appReady, mention } from './app';
import { startLoginProxy, type LoginProxy, type TurnsAway } from './login-proxy';
import { FITTED_SIZES, SCHEMES, expectFitsWidth } from './width';

// Stella behind a login proxy that ends its own session first (docs/dev/02 §2.18); only in the `pwa` project, as it needs the service worker.

const PIXEL = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
	'base64'
);

let proxy: LoginProxy | null = null;

test.afterEach(async () => {
	await proxy?.close();
	proxy = null;
});

const signInBanner = (page: Page) => page.getByTestId('sign-in-banner');
const offlineBanner = (page: Page) => page.getByTestId('offline-banner');
const kept = (page: Page) => page.getByTestId('outbox').locator('article');
const inStream = (page: Page, text: string) => page.getByTestId('stream').getByText(text);
const peopleTab = (page: Page) => page.locator('a[href="/contacts"]:visible').first();
const homeTab = (page: Page) => page.locator('a[href="/"]:visible').last();
/** The sheet the capture field opens in on a phone. */
const composer = (page: Page) => page.getByTestId('compose-sheet');

/** Waits until the worker controls the page; a session that ends before then turns its install away. */
async function workerReady(page: Page): Promise<void> {
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
		if (navigator.serviceWorker.controller) return;
		await new Promise((resolve) =>
			navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true })
		);
	});
}

/** Opens `path` through the proxy and waits until the worker controls the page. */
async function open(page: Page, stella: LoginProxy, path = '/'): Promise<void> {
	await page.goto(stella.url + path);
	await appReady(page);
	await workerReady(page);
}

/** Types a moment about Lena, as every moment names somebody. */
async function write(page: Page, text: string): Promise<void> {
	await mention(page, 'Lena', /Lena Brunner/);
	await page.getByLabel('What happened?').pressSequentially(text);
}

function isKept(page: Page, path: string): Promise<boolean> {
	return page.evaluate(async (wanted) => {
		for (const name of await caches.keys()) {
			if (await (await caches.open(name)).match(wanted)) return true;
		}
		return false;
	}, path);
}

/** Shares `words` the way the phone's Share menu does, and ends on the sheet that holds them. */
async function shareInto(page: Page, words: string): Promise<void> {
	await page.evaluate((text) => {
		const form = document.createElement('form');
		form.method = 'POST';
		form.action = '/share';
		form.enctype = 'multipart/form-data';
		const field = document.createElement('input');
		field.name = 'text';
		field.value = text;
		form.append(field);
		document.body.append(form);
		form.submit();
	}, words);
	await expect(page).toHaveURL(/\/share\?pending=/);
	await expect(page.getByTestId('share-sheet')).toContainText(words);
	await appReady(page);
}

/** What the page hears when the phone joins a network, which makes the worker look. */
const lookAgain = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('online')));

/** Signs in at the proxy, and is done once Stella's page is back. */
async function letIn(page: Page): Promise<void> {
	await expect(page.getByRole('heading', { name: 'Login proxy' })).toBeVisible();
	await page.getByRole('button', { name: 'Let me in' }).click();
	await appReady(page);
}

for (const turnsAway of ['redirect', '401'] satisfies TurnsAway[]) {
	test(`keeps an entry and a share through a proxy's ended session, and both arrive after the sign-in (${turnsAway})`, async ({
		page,
		context,
		baseURL
	}) => {
		const stella = (proxy = await startLoginProxy(baseURL!, turnsAway));
		const entry = `fed the ducks behind a ${turnsAway} proxy ${test.info().repeatEachIndex}`;
		const words = `a recipe behind a ${turnsAway} proxy ${test.info().repeatEachIndex}`;
		const sheet = await context.newPage();
		await open(page, stella);
		await peopleTab(page).click();
		await expect.poll(() => isKept(page, '/contacts/__data.json')).toBe(true);
		await homeTab(page).click();
		await expect.poll(() => isKept(page, '/__data.json')).toBe(true);
		await open(sheet, stella);
		await shareInto(sheet, words);
		const sheetAddress = sheet.url();

		stella.endSession();
		// A tap is answered by the kept page, and the hint is not "offline".
		await peopleTab(page).click();
		await expect(page.getByRole('heading', { name: 'People', level: 1 })).toBeVisible();
		await expect(signInBanner(page)).toContainText('Your sign-in has run out.');
		await expect(offlineBanner(page)).toHaveCount(0);
		await homeTab(page).click();
		await page.locator('nav a[aria-label="Write a moment"]').click();
		await write(page, entry);
		await composer(page).getByRole('button', { name: /^Save/ }).click();
		await expect(kept(page)).toContainText(entry);
		await expect(kept(page)).toContainText('Not sent yet');

		await expect(signInBanner(sheet)).toBeVisible();
		await expect(sheet.getByTestId('share-offline')).toContainText('once you have signed in again');
		expect(stella.logins()).toBe(0);
		await signInBanner(sheet).getByRole('button', { name: 'Sign in again' }).click();
		await letIn(sheet);

		// Back on the same page, with the share still there and the entry sent on its own.
		await expect(sheet).toHaveURL(sheetAddress);
		await expect(sheet.getByTestId('share-sheet')).toContainText(words);
		await expect(signInBanner(sheet)).toHaveCount(0);
		await expect(inStream(page, entry)).toBeVisible();
		await expect(page.getByTestId('outbox')).toHaveCount(0);
		await expect(signInBanner(page)).toHaveCount(0);

		await sheet.getByTestId('share-search').fill('Lena');
		await sheet.getByTestId('share-people').getByRole('button', { name: /Lena/ }).first().click();
		await sheet.getByTestId('share-save').click();
		await expect(sheet).toHaveURL(/\/contacts\//);
		await page.reload();
		await expect(inStream(page, words)).toBeVisible();
		// One press, one login page: nothing reloaded by itself.
		expect(stella.logins()).toBe(1);
	});
}

test('signs in beside a page that holds unsaved text, and the text stays', async ({
	page,
	baseURL
}) => {
	const stella = (proxy = await startLoginProxy(baseURL!, 'redirect'));
	const text = `typed before the sign-in ran out ${test.info().repeatEachIndex}`;
	// Wide, where the composer is part of the page and the line stays in reach beside it.
	await page.setViewportSize({ width: 1194, height: 834 });
	await open(page, stella);
	const field = page.getByLabel('What happened?');
	await write(page, text);

	stella.endSession();
	await lookAgain(page);
	const button = signInBanner(page).getByRole('button', { name: 'Sign in again' });
	const [beside] = await Promise.all([page.waitForEvent('popup'), button.click()]);
	await letIn(beside);
	await expect(beside.getByRole('heading', { name: 'What happened?' })).toBeVisible();

	await expect(signInBanner(page)).toHaveCount(0);
	await expect(field).toHaveValue(new RegExp(text));
	await page.getByRole('button', { name: /^Save/ }).click();
	await expect(inStream(page, text)).toBeVisible();
});

test('says so when a save is what the proxy turns away, and keeps the entry', async ({
	page,
	baseURL
}) => {
	const stella = (proxy = await startLoginProxy(baseURL!, '401'));
	const text = `saved as the sign-in ran out ${test.info().repeatEachIndex}`;
	await open(page, stella);
	await page.locator('nav a[aria-label="Write a moment"]').click();
	await write(page, text);
	stella.endSession();
	await composer(page).getByRole('button', { name: /^Save/ }).click();

	await expect(signInBanner(page)).toBeVisible();
	await expect(offlineBanner(page)).toHaveCount(0);
	await expect(kept(page)).toContainText(text);
	await signInBanner(page).getByRole('button', { name: 'Sign in again' }).click();
	await letIn(page);
	await expect(inStream(page, text)).toBeVisible();
	await expect(page.getByTestId('outbox')).toHaveCount(0);
});

test('says so when the photo of a saved entry is what the proxy turns away, and sends it after', async ({
	page,
	baseURL
}) => {
	const stella = (proxy = await startLoginProxy(baseURL!, 'redirect'));
	const text = `pictured as the sign-in ran out ${test.info().repeatEachIndex}`;
	await open(page, stella);
	await page.locator('nav a[aria-label="Write a moment"]').click();
	await write(page, text);
	await composer(page).getByRole('button', { name: 'Add photos' }).click();
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('menuitem', { name: 'From this device' }).click();
	await (await chooser).setFiles([{ name: 'ducks.png', mimeType: 'image/png', buffer: PIXEL }]);
	await expect(composer(page).getByTestId('photo-count')).toHaveText('1');
	// The entry and the page read again after it still pass, so only the upload can bring up the line.
	stella.turnAwayOnly('/api/commands/photo', '/healthz');
	await composer(page).getByRole('button', { name: /^Save/ }).click();

	await expect(signInBanner(page)).toBeVisible();
	await expect(offlineBanner(page)).toHaveCount(0);
	const entry = page.getByTestId('stream').locator('article', { hasText: text });
	await expect(entry).toBeVisible();
	await expect(kept(page)).toContainText(text);
	await expect(kept(page)).toContainText('Photos not sent yet');

	stella.endSession();
	await signInBanner(page).getByRole('button', { name: 'Sign in again' }).click();
	const upload = page.waitForResponse((answer) => answer.url().endsWith('/api/commands/photo'));
	await letIn(page);
	expect((await upload).status()).toBe(200);
	await expect(page.getByTestId('outbox')).toHaveCount(0);
	await expect(entry.locator('img[src*="/media/"]').first()).toBeVisible();
});

test('keeps text typed into a field that had the focus before the page was ready', async ({
	page,
	baseURL
}) => {
	const stella = (proxy = await startLoginProxy(baseURL!, 'redirect'));
	await page.setViewportSize({ width: 1194, height: 834 });
	let release = () => {};
	const focused = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/*.js', async (route) => {
		await focused;
		await route.continue();
	});
	await page.goto(stella.url, { waitUntil: 'commit' });
	const field = page.getByLabel('What happened?');
	await field.focus();
	release();
	await appReady(page);
	await expect(field).toBeFocused();
	await page.keyboard.type('typed without another tap');

	await workerReady(page);
	stella.endSession();
	await lookAgain(page);
	const button = signInBanner(page).getByRole('button', { name: 'Sign in again' });
	const [beside] = await Promise.all([page.waitForEvent('popup'), button.click()]);
	await letIn(beside);
	await expect(field).toHaveValue('typed without another tap');
});

test('fits every width with the sign-in line shown', async ({ page, baseURL }) => {
	const stella = (proxy = await startLoginProxy(baseURL!, 'redirect'));
	await open(page, stella);
	for (const path of ['/', '/contacts', '/share', '/settings/same-address']) {
		await open(page, stella, path);
		stella.endSession();
		await lookAgain(page);
		await expect(signInBanner(page)).toBeVisible();
		await expect(page.getByText(/offline/i)).toHaveCount(0);
		for (const size of FITTED_SIZES) {
			for (const colorScheme of SCHEMES) {
				await page.setViewportSize(size);
				await page.emulateMedia({ colorScheme });
				await expectFitsWidth(page);
			}
		}
		await signInBanner(page).getByRole('button', { name: 'Sign in again' }).click();
		await letIn(page);
		await expect(signInBanner(page)).toHaveCount(0);
	}
});
