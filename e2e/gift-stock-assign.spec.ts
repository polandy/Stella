import { expect, FIXED_NOW, test, type Browser, type Locator, type Page } from './test';
import { appReady, isoDaysAfter, pickPerson, releaseSelfClaim, serverToday, signIn } from './app';
import { personIdOf, seedHousehold } from './seed';
import { UNDO_WINDOW_MS } from '../src/lib/undo/pending-removals';
import { DEMO_ADMIN_PASSWORD, DEMO_MEMBER_EMAIL } from '../src/lib/server/db/demo-constants';

// Handing pieces of the stock to people (docs/dev/02 §2.25.17).

test.use({ shiftedDate: false });

// Assigning presents from the stock (docs/dev/02 §2.25.17): pieces handed to people, each a bought
// gift on their card; one goes back to the stock; a piece for a member stays a surprise. Names are the run's own.

const DESKTOP = { width: 1280, height: 800 } as const;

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

async function addToStock(page: Page, title: string, count: number): Promise<void> {
	await page.getByTestId('stock-add').click();
	const sheet = page.getByTestId('stock-sheet');
	await sheet.getByTestId('stock-title').fill(title);
	await sheet.getByTestId('stock-count').fill(String(count));
	await sheet.getByTestId('stock-save').click();
	await expect(sheet).toBeHidden();
	await expect(cardOf(page, title)).toHaveCount(1);
}

/** Picks a person in the sheet's search; the panel is closed by a click on the heading, as Escape would close the dialog. */
async function choose(sheet: Locator, name: string): Promise<void> {
	await sheet.getByRole('combobox').click();
	await sheet.getByRole('combobox').fill(name);
	await sheet.getByTestId('person-search-listbox').getByRole('option', { name }).click();
	await sheet.getByRole('heading').click();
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

test('Assign… hands pieces to people, each a bought gift of their own; one goes back, a given one is freed by its removal', async ({
	page
}, testInfo) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await page.setViewportSize(DESKTOP);
	await signIn(page);
	const today = await serverToday(page);
	const birthday = isoDaysAfter(today, 5);
	const letters = runLetters();
	const mia = `Mia Vorrat${letters}`;
	const noah = `Noah Vorrat${letters}`;
	const lea = `Lea Vorrat${letters}`;
	const title = `Lego fire station ${letters}`;
	const seventh = `${Number(birthday.slice(0, 4)) - 7}${birthday.slice(4)}`;
	await seedHousehold(page, [mia, noah, lea], [], {}, [], [], [], {
		[mia]: seventh,
		[noah]: seventh
	});

	await openStock(page);
	await addToStock(page, title, 3);
	const card = cardOf(page, title);

	// Mia and Noah, each for their own next birthday.
	await card.getByTestId('stock-item-assign').click();
	const sheet = page.getByTestId('stock-assign-sheet');
	await expect(sheet.getByTestId('stock-assign-free')).toHaveText('3 of 3 free');
	await choose(sheet, mia);
	await expect(sheet.getByTestId('stock-assign-occasions').getByRole('button').first()).toHaveText(
		/^Birthday · /
	);
	await choose(sheet, noah);
	await expect(sheet.getByTestId('stock-assign-left')).toHaveText('1 free afterwards');
	await sheet.screenshot({ path: testInfo.outputPath('assign-sheet.png') });
	await sheet.getByTestId('stock-assign-save').click();
	await expect(sheet).toBeHidden();
	await expect(card.getByTestId('stock-item-free')).toHaveText('1 free');
	await expect(card.getByTestId('stock-piece')).toHaveCount(2);
	await expect(card.getByTestId('stock-piece').filter({ hasText: mia })).toContainText(
		'For the 7th birthday'
	);

	// Whoever has one is not offered again; Lea has no birthday, so only Christmas or Now.
	await card.getByTestId('stock-item-assign').click();
	await expect(sheet.getByTestId('stock-assign-holders')).toContainText(mia);
	await expect(sheet.getByTestId('stock-assign-holders')).toContainText(noah);
	await choose(sheet, lea);
	await expect(sheet.getByTestId('stock-assign-no-birthday')).toContainText(lea);
	await expect(sheet.getByTestId('stock-assign-save')).toBeDisabled();
	await sheet.getByRole('button', { name: 'Now', exact: true }).click();
	await expect(sheet.getByTestId('stock-assign-left')).toHaveText('none free afterwards');
	await sheet.getByTestId('stock-assign-save').click();
	await expect(sheet).toBeHidden();
	await expect(card.getByTestId('stock-item-free')).toHaveText('0 free');
	await expect(card.getByTestId('stock-item-assign')).toHaveCount(0);
	await expect(card.getByTestId('stock-piece').filter({ hasText: lea })).toContainText(
		'Ready to give'
	);
	await card.screenshot({ path: testInfo.outputPath('stock-card.png') });

	// On Mia's card it waits as a bought gift from the stock; back it goes, after the undo window.
	await page.goto(`/contacts/${personIdOf(mia)}`);
	await appReady(page);
	const ready = page.locator('#section-gifts').getByTestId('gift-ready').locator('li', {
		hasText: title
	});
	await expect(ready.getByTestId('gift-from-stock')).toHaveText('from the stock');
	await expect(ready.getByTestId('gift-not-bought')).toHaveCount(0);
	await page.locator('#section-gifts').screenshot({ path: testInfo.outputPath('gift-row.png') });
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
	await ready.getByRole('button', { name: 'Back to the stock' }).click();
	await expect(ready).toHaveCount(0);
	await expect(page.getByTestId('toast-undo')).toContainText(`${title} goes back to the stock`);
	const committed = page.waitForResponse(
		(response) => response.request().method() === 'POST' && response.url().includes('removeGift')
	);
	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	expect((await committed).ok()).toBe(true);
	await page.clock.resume();

	await openStock(page);
	await expect(cardOf(page, title).getByTestId('stock-item-free')).toHaveText('1 free');
	await expect(cardOf(page, title).getByTestId('stock-piece').filter({ hasText: mia })).toHaveCount(
		0
	);

	// Noah's is given: the stock's line says when; removing the given gift frees its piece again.
	const noahCard = page.locator('#section-gifts');
	await page.goto(`/contacts/${personIdOf(noah)}`);
	await appReady(page);
	const noahReady = noahCard.getByTestId('gift-ready').locator('li', { hasText: title });
	await noahReady.getByRole('button', { name: 'Mark as given…' }).click();
	await noahReady
		.getByTestId('mark-given')
		.getByRole('button', { name: 'Mark as given', exact: true })
		.click();
	await expect(noahCard.getByRole('tab', { name: /^Given/, selected: true })).toBeVisible();
	const noahGiven = noahCard.getByTestId('gift-year').locator('li', { hasText: title });
	await expect(noahGiven).toHaveCount(1);

	await openStock(page);
	await expect(
		cardOf(page, title).getByTestId('stock-piece').filter({ hasText: noah })
	).toContainText(/given \d{1,2} \w+ \d{4}/);

	await page.goto(`/contacts/${personIdOf(noah)}`);
	await appReady(page);
	await noahCard.getByRole('tab', { name: /^Given/ }).click();
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
	await noahGiven.getByRole('button', { name: `Remove “${title}”` }).click();
	await expect(noahGiven).toHaveCount(0);
	await expect(page.getByTestId('toast-undo')).toContainText(`${title} is free again in the stock`);
	const removed = page.waitForResponse(
		(response) => response.request().method() === 'POST' && response.url().includes('removeGift')
	);
	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	expect((await removed).ok()).toBe(true);
	await page.clock.resume();

	await openStock(page);
	await expect(cardOf(page, title).getByTestId('stock-item-free')).toHaveText('2 free');
	await expect(
		cardOf(page, title).getByTestId('stock-piece').filter({ hasText: noah })
	).toHaveCount(0);
});

test('a piece assigned to a member stays a surprise: her stock counts it out, the author’s shows it', async ({
	page,
	browser
}) => {
	await page.setViewportSize(DESKTOP);
	await signIn(page);
	const letters = runLetters();
	const name = `Hanna Vorrat${letters}`;
	const title = `Candle ${letters}`;
	await seedHousehold(page, [name]);

	const nina = await signInAsNina(browser);
	try {
		await nina.goto('/settings');
		await pickPerson(nina.getByLabel('Which of these people is you'), name);
		await nina.getByRole('button', { name: 'Save' }).click();
		await expect(nina.getByText('Saved.')).toBeVisible();

		await openStock(page);
		await addToStock(page, title, 2);
		await cardOf(page, title).getByTestId('stock-item-assign').click();
		const sheet = page.getByTestId('stock-assign-sheet');
		await choose(sheet, name);
		await sheet.getByRole('button', { name: 'Now', exact: true }).click();
		await sheet.getByTestId('stock-assign-save').click();
		await expect(sheet).toBeHidden();

		// The author sees the piece and whom it went to.
		await expect(cardOf(page, title).getByTestId('stock-item-count')).toHaveText('2 bought');
		await expect(cardOf(page, title).getByTestId('stock-item-free')).toHaveText('1 free');
		await expect(cardOf(page, title).getByTestId('stock-piece')).toContainText(name);

		// Nina sees one bought and one free: the piece kept from her is not counted, nor named.
		await openStock(nina);
		const hers = cardOf(nina, title);
		await expect(hers.getByTestId('stock-item-count')).toHaveText('1 bought');
		await expect(hers.getByTestId('stock-item-free')).toHaveText('1 free');
		await expect(hers.getByTestId('stock-piece')).toHaveCount(0);
		await expect(hers).not.toContainText(name);
	} finally {
		await releaseSelfClaim(nina);
		await nina.context().close();
	}
});
