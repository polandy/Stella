import { expect, test, type BrowserContext, type Page, type Route } from './test';
import { NETWORK_PATIENCE_MS } from '../src/lib/pwa/cache-policy';
import { COMMAND_PATIENCE_MS } from '../src/lib/pwa/outbox';
import {
	SESSION_REFUSED,
	SESSION_REFUSED_HEADER,
	announceMember
} from '../src/lib/pwa/member-binding';
import { ASK_REACHABILITY, REPORT_REACHABILITY, checkMessage } from '../src/lib/pwa/reachability';
import { addPerson, signIn } from './app';
import { linkCardFace, photoTab, unlinkFace, uploadPhotos } from './photo-card';

// Offline with the service worker running (docs/dev/02 §2.18), only in the `pwa` project; `neverAnswer` is the flight-mode-behind-VPN hang of 0.0.19-rc.1, beside `setOffline`.

/** Stella's own refusal of a session, mark included. */
const REFUSAL = { status: 401, headers: { [SESSION_REFUSED_HEADER]: SESSION_REFUSED }, body: '' };

/** Waits until the service worker controls the page, so its fetches go through the worker. */
async function underWorker(page: Page): Promise<void> {
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
		if (navigator.serviceWorker.controller) return;
		await new Promise((resolve) =>
			navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true })
		);
	});
}

/** Whether the worker says Stella answers, asked the way a page that has just opened asks. */
function workerSays(page: Page): Promise<boolean> {
	return page.evaluate(
		({ ask, report }) =>
			new Promise<boolean>((resolve) => {
				const worker = navigator.serviceWorker;
				const heard = (event: MessageEvent) => {
					if (event.data?.type !== report) return;
					worker.removeEventListener('message', heard);
					resolve(event.data.reachable === true);
				};
				worker.addEventListener('message', heard);
				worker.controller?.postMessage(ask);
			}),
		{ ask: ASK_REACHABILITY, report: REPORT_REACHABILITY }
	);
}

/** Whether the worker's cache holds a page, which is what makes it readable offline. */
function isKept(page: Page, path: string): Promise<boolean> {
	return page.evaluate(async (wanted) => {
		for (const name of await caches.keys()) {
			if (await (await caches.open(name)).match(wanted)) return true;
		}
		return false;
	}, path);
}

/** The member id the worker has bound the device to, or null. */
function boundMember(page: Page): Promise<string | null> {
	return page.evaluate(
		() =>
			new Promise<string | null>((resolve, reject) => {
				const open = indexedDB.open('stella-session', 1);
				open.onupgradeneeded = () => open.result.createObjectStore('session');
				open.onerror = () => reject(open.error);
				open.onsuccess = () => {
					const read = open.result.transaction('session').objectStore('session').get('member');
					read.onerror = () => reject(read.error);
					read.onsuccess = () => {
						open.result.close();
						resolve(typeof read.result === 'string' ? read.result : null);
					};
				};
			})
	);
}

/** Leaves a share waiting the way the worker does, and how many wait. */
function waitingShares(page: Page, add = false): Promise<number> {
	return page.evaluate(
		(put) =>
			new Promise<number>((resolve, reject) => {
				const open = indexedDB.open('stella-share', 1);
				open.onupgradeneeded = () => open.result.createObjectStore('shares', { keyPath: 'id' });
				open.onerror = () => reject(open.error);
				open.onsuccess = () => {
					const tx = open.result.transaction('shares', 'readwrite');
					const store = tx.objectStore('shares');
					if (put)
						store.put({
							id: 'waiting',
							title: 't',
							text: '',
							url: '',
							photos: [],
							photoCount: 0,
							savedAt: 0
						});
					const count = store.count();
					tx.oncomplete = () => {
						open.result.close();
						resolve(count.result);
					};
					tx.onerror = () => reject(tx.error);
				};
			}),
		add
	);
}

/** A network that takes every request and answers none — the phone in flight mode. */
async function neverAnswer(context: BrowserContext): Promise<void> {
	await context.route('**/*', () => {});
}

/** Back online; the page hears `online` only once Playwright has lifted offline from the worker too. */
async function backOnline(page: Page, context: BrowserContext): Promise<void> {
	await page.evaluate(() => {
		const held = (event: Event) => event.stopImmediatePropagation();
		window.addEventListener('online', held, { capture: true });
		(window as Window & { releaseOnline?: () => void }).releaseOnline = () =>
			window.removeEventListener('online', held, { capture: true });
	});
	await context.setOffline(false);
	await page.evaluate(() => {
		(window as Window & { releaseOnline?: () => void }).releaseOnline?.();
		window.dispatchEvent(new Event('online'));
	});
}

/** The phone's People tab — the sidebar link of the same name is hidden at this width. */
const peopleTab = (page: Page) => page.locator('a[href="/contacts"]:visible').first();
/** The tab bar's Home: the top bar slides away after scrolling (docs/dev/05 §5.4). */
const homeTab = (page: Page) => page.locator('a[href="/"]:visible').last();

/** By tapping, never the address bar, returning once the device keeps it. */
async function tapToLena(page: Page): Promise<void> {
	await peopleTab(page).click();
	// Home links to Lena too: the tap is meant for the list, so the list has to be there.
	await expect(page.getByRole('heading', { name: 'People', level: 1 })).toBeVisible();
	await page
		.getByRole('link', { name: /Lena Brunner/ })
		.first()
		.click();
	await expect(page.getByRole('heading', { name: 'Lena Brunner' })).toBeVisible();
	// The worker keeps a tap's data after handing it over, so the cache is the signal.
	const lena = new URL(page.url()).pathname;
	await expect.poll(() => isKept(page, `${lena}/__data.json`)).toBe(true);
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
	await underWorker(page);
});

test('opens Settings offline without it ever having been read', async ({ page, context }) => {
	// The worker keeps it when it takes over; the cache holding it is the signal, not a wait.
	await expect.poll(() => isKept(page, '/settings')).toBe(true);
	await context.setOffline(true);

	await page.getByRole('link', { name: 'Settings' }).first().click();
	await expect(page.getByRole('heading', { name: 'Language' })).toBeVisible();
});

test('opens People and Circles offline without them ever having been read, and says how old they are', async ({
	page,
	context
}) => {
	// Kept as the worker takes over, in order, so Circles being there means People is too.
	await expect.poll(() => isKept(page, '/circles')).toBe(true);
	await context.setOffline(true);

	// A phone reaches Circles through People's strip of views.
	await peopleTab(page).click();
	await page.getByRole('tab', { name: 'Circles' }).click();
	await expect(page.getByRole('heading', { name: 'Circles', level: 1 })).toBeVisible();
	// The exact wording (today, yesterday, a date) is `copy-age.test.ts`'s; here, that it is said.
	await expect(page.getByTestId('offline-banner')).toHaveText(
		/from this device, as of .*\d{2}:\d{2}/
	);

	await peopleTab(page).click();
	await expect(page.getByRole('heading', { name: 'People', level: 1 })).toBeVisible();
});

test('opens a page offline that was only ever reached by tapping', async ({ page, context }) => {
	await tapToLena(page);
	await homeTab(page).click();
	await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
	await context.setOffline(true);

	await tapToLena(page);
});

test('finds a person with the Search tab offline and opens them', async ({ page, context }) => {
	// The search reads the shell's people (docs/dev/02 §2.9); the page comes from the worker's cache.
	await tapToLena(page);
	// Away to People, not Home: Home fetches its next page by itself, and failing offline that reloads under the finder.
	// The tab bar's link: the top bar's slides away after scrolling (docs/dev/05 §5.4).
	await page.locator('a[href="/contacts"]:visible').last().click();
	await expect(page.getByRole('heading', { name: 'People', level: 1 })).toBeVisible();
	await context.setOffline(true);

	await page.getByRole('navigation').getByRole('button', { name: 'Search' }).click();
	// The recently opened section is the device's own, so it is there offline too.
	await expect(
		page.getByRole('group', { name: 'Recently opened' }).getByRole('option').first()
	).toHaveAccessibleName(/^Lena Brunner/);
	await page
		.getByRole('combobox', { name: 'Find a person or anything written' })
		.pressSequentially('lena');
	await page.getByRole('option', { name: /^Lena Brunner/ }).click();
	await expect(page.getByRole('heading', { name: 'Lena Brunner' })).toBeVisible();
});

test('answers from the device when requests are never answered, and keeps a new person', async ({
	page,
	context
}) => {
	await tapToLena(page);
	await page.goto('/contacts/new');
	await expect(page.getByLabel('First name')).toBeVisible();
	await neverAnswer(context);

	// The first save waits its full patience for an answer, then keeps the person.
	await page.getByLabel('First name').fill('Stillo');
	await page.getByLabel('Last name').fill('Funkloch');
	await page.getByRole('button', { name: 'Add person' }).last().click();
	await expect(
		page.getByRole('status').filter({ hasText: 'Stillo Funkloch is kept on this device' })
	).toBeVisible({ timeout: COMMAND_PATIENCE_MS + 5_000 });

	// A kept page opens once the network's patience runs out; without the limit the tap waits forever.
	test.setTimeout(COMMAND_PATIENCE_MS + 4 * NETWORK_PATIENCE_MS + 10_000);
	await tapToLena(page);
});

test('keeps the page it had when the session has lapsed, not the way to sign in', async ({
	page,
	context
}) => {
	await tapToLena(page);
	const lena = new URL(page.url()).pathname;

	// Without a session the data is a redirect in a plain 200, asked as a tap asks so the worker would keep it.
	const session = await context.cookies();
	await context.clearCookies();
	const lapsed = await page.evaluate(
		(path) =>
			fetch(`${path}/__data.json?x-sveltekit-invalidated=001`).then((answer) => answer.text()),
		lena
	);
	expect(lapsed).toContain('"type":"redirect"');
	await context.addCookies(session);

	// Offline, the copy is still Lena's page: a kept redirect would send the tap to sign-in.
	await homeTab(page).click();
	await context.setOffline(true);
	await tapToLena(page);
	await expect(page).toHaveURL(lena);
});

test('drops the Immich tab offline and keeps the gallery', async ({ page, context }) => {
	await addPerson(page, 'Funkline', 'Kartenbild');
	const href = new URL(page.url()).pathname;
	try {
		await uploadPhotos(page, 1);
		await linkCardFace(page, 'Funkline Kartenbild');
		const all = page.getByTestId('photo-grid').and(page.locator('[data-view="all"]'));
		await expect(all.locator('li[data-source="immich"]').first()).toBeVisible();

		// Nothing from Immich is shown offline (docs/dev/02 §2.24.3): the tab and its photos in All go.
		await context.setOffline(true);
		await expect(photoTab(page, 'Immich')).toHaveCount(0);
		await expect(photoTab(page, 'Stella')).toBeVisible();
		await expect(all.locator('li[data-source="immich"]')).toHaveCount(0);
		await expect(all.locator('li[data-source="stella"] img')).toBeVisible();
	} finally {
		await context.setOffline(false);
		await unlinkFace(page, href);
	}
});

test('greys out From Immich offline, and offers it again once back', async ({ page, context }) => {
	// Nothing from Immich is kept for later (docs/dev/02 §2.24.9): the item stays, saying why it waits.
	await page.locator('nav a[aria-label="Write a moment"]').click();
	const sheet = page.getByTestId('compose-sheet');
	await expect(sheet).toBeVisible();
	try {
		await context.setOffline(true);
		await sheet.getByRole('button', { name: 'Add photos' }).click();
		const fromImmich = page.getByRole('menuitem', { name: /^From Immich/ });
		await expect(fromImmich).toHaveAttribute('aria-disabled', 'true');
		await expect(fromImmich).toContainText('Needs a connection');
		await expect(page.getByRole('menuitem', { name: 'From this device' })).toBeVisible();

		await backOnline(page, context);
		await expect(fromImmich).toHaveAttribute('aria-disabled', 'false');
		await expect(fromImmich).not.toContainText('Needs a connection');
	} finally {
		await context.setOffline(false);
	}
});

test('keeps From Immich greyed when an answer sent before going offline lands after', async ({
	page,
	context
}) => {
	// A late answer to an earlier request must not make Stella reachable again.
	await page.locator('nav a[aria-label="Write a moment"]').click();
	const sheet = page.getByTestId('compose-sheet');
	await expect(sheet).toBeVisible();
	let hold!: (route: Route) => void;
	const inFlight = new Promise<Route>((resolve) => (hold = resolve));
	await context.route('**/contacts/__data.json*', (route) => hold(route));
	const answered = page.evaluate(() =>
		fetch('/contacts/__data.json').then(
			() => null,
			() => null
		)
	);
	const route = await inFlight;
	try {
		await context.setOffline(true);
		await sheet.getByRole('button', { name: 'Add photos' }).click();
		const fromImmich = page.getByRole('menuitem', { name: /^From Immich/ });
		await expect(fromImmich).toHaveAttribute('aria-disabled', 'true');

		await route.fulfill({ status: 204 });
		await answered;
		expect(await workerSays(page)).toBe(false);
		await expect(fromImmich).toHaveAttribute('aria-disabled', 'true');
	} finally {
		await context.setOffline(false);
	}
});

test.describe('after signing out', () => {
	// Its own session, so signing out cannot end the stored one the other cases start from.
	test.use({ storageState: { cookies: [], origins: [] } });

	test('keeps the offline screen through a sign-out', async ({ page }) => {
		// The worker keeps it with the shell when it installs; the cache is the signal.
		await expect.poll(() => isKept(page, '/offline')).toBe(true);

		// On a phone, signing out sits in Settings.
		await page.getByRole('link', { name: 'Settings' }).first().click();
		await page.getByRole('button', { name: 'Sign out' }).click();
		await expect(page).toHaveURL(/login/);
		await signIn(page);
		await underWorker(page);

		// The offline screen belongs to the shell and stays until the next build.
		await expect.poll(() => isKept(page, '/settings')).toBe(true);
		expect(await isKept(page, '/offline')).toBe(true);
	});
});

test('empties the kept pages when the worker is told another member signed in', async ({
	page
}) => {
	await tapToLena(page);
	const lena = new URL(page.url()).pathname;

	await page.evaluate(
		(message) => navigator.serviceWorker.controller?.postMessage(message),
		announceMember('another-member')
	);

	await expect.poll(() => isKept(page, `${lena}/__data.json`)).toBe(false);
	// The shell is nobody's data and stays.
	expect(await isKept(page, '/offline')).toBe(true);
});

test('tells the worker the signed-in member, and another one empties pages and waiting shares', async ({
	page
}) => {
	await tapToLena(page);
	const lena = new URL(page.url()).pathname;
	// The page announces on its own; the binding is what a later, different member is compared with.
	await expect.poll(() => boundMember(page)).toMatch(/\S/);
	await waitingShares(page, true);
	expect(await waitingShares(page)).toBe(1);

	await page.evaluate(
		(message) => navigator.serviceWorker.controller?.postMessage(message),
		announceMember('another-member')
	);

	await expect.poll(() => waitingShares(page)).toBe(0);
	await expect.poll(() => isKept(page, `${lena}/__data.json`)).toBe(false);
});

test('empties pages and waiting shares and unbinds the device when Stella answers 401', async ({
	page,
	context
}) => {
	await tapToLena(page);
	const lena = new URL(page.url()).pathname;
	await expect.poll(() => boundMember(page)).toMatch(/\S/);
	await waitingShares(page, true);

	await context.route('**/__data.json*', (route) => route.fulfill(REFUSAL));
	await page.evaluate((path) => fetch(`${path}/__data.json?x-sveltekit-invalidated=001`), lena);

	await expect.poll(() => isKept(page, `${lena}/__data.json`)).toBe(false);
	await expect.poll(() => waitingShares(page)).toBe(0);
	await expect.poll(() => boundMember(page)).toBeNull();
	// The shell is nobody's data and stays.
	expect(await isKept(page, '/offline')).toBe(true);
});

test("empties pages and waiting shares when the worker's own health probe is answered 401", async ({
	page,
	context
}) => {
	await tapToLena(page);
	const lena = new URL(page.url()).pathname;
	await expect.poll(() => boundMember(page)).toMatch(/\S/);
	await waitingShares(page, true);

	await context.route('**/healthz', (route) => route.fulfill(REFUSAL));
	await page.evaluate(
		(message) => navigator.serviceWorker.controller?.postMessage(message),
		checkMessage(true)
	);

	await expect.poll(() => isKept(page, `${lena}/__data.json`)).toBe(false);
	await expect.poll(() => waitingShares(page)).toBe(0);
	await expect.poll(() => boundMember(page)).toBeNull();
});

test('empties the device when the real Stella refuses a session that is gone', async ({
	page,
	context
}) => {
	await tapToLena(page);
	const lena = new URL(page.url()).pathname;
	await expect.poll(() => boundMember(page)).toMatch(/\S/);
	await waitingShares(page, true);

	await context.clearCookies();
	const status = await page.evaluate(() => fetch('/media/any').then((answer) => answer.status));

	expect(status).toBe(401);
	await expect.poll(() => isKept(page, `${lena}/__data.json`)).toBe(false);
	await expect.poll(() => waitingShares(page)).toBe(0);
	await expect.poll(() => boundMember(page)).toBeNull();
});
