import { expect, test, type Browser, type Page } from './test';
import { appReady, signIn } from './app';
import { DEMO_ADMIN_PASSWORD, DEMO_MEMBER_EMAIL } from '../src/lib/server/db/demo-constants';

// The gift stock's flows between browser and server (docs/dev/02 §2.25.17): who sees an item, on
// the stock and in search; an add kept offline; Undo of a removal; an archive round trip. Names are the run's own.

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

const cardOf = (page: Page, title: string) =>
	page.getByTestId('stock-item').filter({ hasText: title });

async function openStock(page: Page): Promise<void> {
	await page.goto('/gifts/stock');
	await appReady(page);
}

/** Adds an item through the desktop sheet; `private` ticks *Only me*. */
async function addToStock(
	page: Page,
	title: string,
	opts: { count?: number; place?: string; private?: boolean } = {}
): Promise<void> {
	await page.getByTestId('stock-add').click();
	const sheet = page.getByTestId('stock-sheet');
	await sheet.getByTestId('stock-title').fill(title);
	if (opts.count !== undefined) await sheet.getByTestId('stock-count').fill(String(opts.count));
	if (opts.place !== undefined) {
		await sheet.getByTestId('stock-elsewhere').click();
		await sheet.getByTestId('stock-stored-at').fill(opts.place);
	}
	if (opts.private) await sheet.getByTestId('stock-private').check();
	await sheet.getByTestId('stock-save').click();
	await expect(sheet).toBeHidden();
}

/** Removes an item and leaves through the tab bar, so the removal is sent on the way out. */
async function removeForGood(page: Page, title: string): Promise<void> {
	await cardOf(page, title)
		.getByRole('button', { name: `Remove “${title}” from the stock` })
		.click();
	await expect(cardOf(page, title)).toHaveCount(0);
	const sent = page.waitForResponse(
		(response) => response.url().includes('?/removeStock') && response.request().method() === 'POST'
	);
	await page.getByTestId('gift-list-view').getByRole('tab', { name: 'By occasion' }).click();
	expect((await sent).ok()).toBe(true);
}

const stockHits = (page: Page) => page.getByTestId('search-stock');

async function searchFor(page: Page, query: string): Promise<void> {
	await page.goto(`/search?q=${encodeURIComponent(query)}`);
	await expect(page.getByRole('heading', { name: 'Search', exact: true })).toBeVisible();
}

/** A second browser signed in as the household's other member, Nina. */
async function signInAsNina(browser: Browser): Promise<Page> {
	const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
	const page = await context.newPage();
	await page.goto('/login');
	await page.getByLabel('Email').fill(DEMO_MEMBER_EMAIL);
	await page.getByLabel('Password').fill(DEMO_ADMIN_PASSWORD);
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
	await appReady(page);
	return page;
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
	await openStock(page);
});

test('another member sees a shared item, on the stock and in search, but not a private one', async ({
	page,
	browser
}) => {
	const letters = runLetters();
	const shared = `Kite ${letters}`;
	const mine = `Diary ${letters}`;
	await addToStock(page, shared);
	await addToStock(page, mine, { private: true });

	// The author sees both, in the stock and under *Gift stock* in search.
	await expect(cardOf(page, shared)).toHaveCount(1);
	await expect(cardOf(page, mine)).toHaveCount(1);
	await searchFor(page, letters);
	await expect(stockHits(page).getByRole('heading', { name: /^Gift stock 2$/ })).toBeVisible();
	await expect(stockHits(page)).toContainText(shared);
	await expect(stockHits(page)).toContainText(mine);

	const nina = await signInAsNina(browser);
	try {
		await openStock(nina);
		await expect(cardOf(nina, shared)).toHaveCount(1);
		await expect(cardOf(nina, mine)).toHaveCount(0);
		await searchFor(nina, letters);
		await expect(stockHits(nina)).toContainText(shared);
		await expect(stockHits(nina)).not.toContainText(mine);
		await expect(stockHits(nina).getByTestId('search-count')).toHaveText('1');
	} finally {
		await nina.context().close();
	}
});

test('an item added offline waits on the page and is sent once Stella is back', async ({
	page,
	context
}) => {
	const title = `Yo-yo ${runLetters()}`;
	await context.setOffline(true);
	await addToStock(page, title);
	await expect(page.getByTestId('kept-stock')).toContainText(title);
	await expect(cardOf(page, title)).toHaveCount(0);

	// Listened for before the way opens: coming online sends what is kept at once.
	const sent = page.waitForResponse(
		(response) => response.url().endsWith('/api/commands') && response.request().method() === 'POST'
	);
	await context.setOffline(false);
	expect((await sent).ok()).toBe(true);
	await expect(page.getByTestId('kept-stock')).toHaveCount(0);
	await expect(cardOf(page, title).getByTestId('stock-item-free')).toHaveText('1 free');

	await page.reload();
	await appReady(page);
	await expect(page.getByTestId('kept-stock')).toHaveCount(0);
	await expect(cardOf(page, title).getByTestId('stock-item-free')).toHaveText('1 free');
});

test('Undo brings a removed item back, and it stays after a reload', async ({ page }) => {
	const title = `Spinning top ${runLetters()}`;
	await addToStock(page, title, { count: 2 });

	await cardOf(page, title)
		.getByRole('button', { name: `Remove “${title}” from the stock` })
		.click();
	await expect(cardOf(page, title)).toHaveCount(0);
	const toast = page.getByTestId('toast-undo');
	await toast.getByRole('button', { name: 'Undo' }).click();
	await expect(toast).toHaveCount(0);
	await expect(cardOf(page, title).getByTestId('stock-item-count')).toHaveText('2 bought');

	// A removal still pending would be sent on the way out; this one was taken back.
	await page.reload();
	await appReady(page);
	await expect(cardOf(page, title).getByTestId('stock-item-count')).toHaveText('2 bought');
});

test('an item exported in the archive comes back with its count and place after a restore', async ({
	page
}) => {
	const letters = runLetters();
	const title = `Marble run ${letters}`;
	const place = `Cellar shelf ${letters}`;
	await addToStock(page, title, { count: 3, place });

	const origin = new URL(page.url()).origin;
	const response = await page.request.post('/settings/export', { headers: { origin } });
	expect(response.status()).toBe(200);
	const archive = Buffer.from(await response.body());
	expect(archive.toString('utf8')).toContain(title);

	await removeForGood(page, title);
	await openStock(page);
	await expect(cardOf(page, title)).toHaveCount(0);

	await page.goto('/settings/import/archive');
	await page.locator('input[name=archive]').setInputFiles({
		name: 'stella-household.tar',
		mimeType: 'application/x-tar',
		buffer: archive
	});
	await page.getByRole('button', { name: 'Restore' }).click();
	await expect(
		page.getByTestId('restore-report').locator('[data-kind="gift_stock_item"]')
	).toContainText('1 added');

	await openStock(page);
	const card = cardOf(page, title);
	await expect(card.getByTestId('stock-item-count')).toHaveText('3 bought');
	await expect(card.getByTestId('stock-item-place')).toHaveText(place);
});
