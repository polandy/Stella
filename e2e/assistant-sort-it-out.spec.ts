import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { DEMO_ADMIN_PASSWORD, DEMO_MEMBER_EMAIL } from '../src/lib/server/db/demo-constants';
import { addPerson, appReady, signIn } from './app';

/*
 * *Sort it out* on Home's composer (docs/dev/02 §2.28.1–§2.28.3) and the assistant's read-only
 * section in Settings (§2.28.7), against the demo's scripted stand-in (`STELLA_ASSISTANT_DEMO`):
 * fixed cues — *wünscht sich* a gift, *Erinnern:* a to-do, *zieht* a fact — and a sentence opening
 * on an unknown name leaves that name open. Written after the owner tried it in the app
 * (docs/dev/08 §8.4.1).
 *
 * Each case that saves adds its own person with a first name no other spec uses, so the stand-in
 * recognises exactly that person and what is filed lands on nobody another spec reads.
 */

const PIXEL_9_PRO = { width: 412, height: 915 };

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** A new person whose first name only this case says; returns it and their page's address. */
async function addOwnPerson(page: Page): Promise<{ first: string; url: string }> {
	const first = `Quill${runLetters()}`;
	await addPerson(page, first, `Sorter${runLetters()}`);
	return { first, url: page.url() };
}

const field = (page: Page) => page.getByLabel('What happened?');
const sortButton = (page: Page) => page.getByTestId('sort-it-out');
const proposals = (page: Page) => page.getByTestId('composer-proposals');
const row = (page: Page, kind: string) => proposals(page).locator(`[data-proposal="${kind}"]`);
const composer = (page: Page) => page.locator('form', { has: sortButton(page) });
const primary = (page: Page) => composer(page).getByRole('button', { name: /^(Take all|Save)/ });
const keep = (page: Page, text: string) =>
	proposals(page).getByRole('checkbox', { name: `Save: ${text}` });

/** Writes the text on Home and asks the assistant to sort it. */
async function sortOnHome(page: Page, text: string): Promise<void> {
	await page.goto('/');
	await appReady(page);
	await field(page).fill(text);
	await sortButton(page).click();
	await expect(proposals(page)).toBeVisible();
}

/**
 * Saves and waits for *Moment saved*: it is told once the rows are kept on the device, so a page
 * loaded afterwards cannot cut their keeping short.
 */
async function takeAll(page: Page): Promise<void> {
	await expect(primary(page)).toHaveText(/^\s*Take all/);
	await primary(page).click();
	await expect(page.getByTestId('toasts').getByText('Moment saved', { exact: true })).toBeVisible();
	await expect(proposals(page)).toHaveCount(0);
	await expect(field(page)).toHaveValue('');
}

/**
 * The rows are filed through the outbox one after the other once the moment is in; the person's
 * page shows them all once the last one is there.
 */
async function expectOnPage(
	page: Page,
	url: string,
	expected: readonly (readonly [scope: string, text: string])[]
): Promise<void> {
	await expect(async () => {
		await page.goto(url);
		for (const [scope, text] of expected)
			await expect(page.locator(scope).getByText(text)).toBeVisible({ timeout: 1000 });
	}).toPass();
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

const giftIdea = (page: Page, title: string): Locator =>
	page.getByTestId('gift-ideas').locator('li', { hasText: title });

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('Take all files the moment and a gift, a to-do and a fact on the person it names', async ({
	page
}) => {
	const { first, url } = await addOwnPerson(page);
	const gift = `Fondue-Set ${runLetters()}`;
	const todo = `Rezept schicken ${runLetters()}`;
	await sortOnHome(
		page,
		`${first} wünscht sich ${gift}. Erinnern: ${todo}. ${first} zieht nach Bern.`
	);

	await expect(proposals(page).locator('[data-proposal]')).toHaveCount(3);
	await expect(row(page, 'gift').locator('input:not([type])')).toHaveValue(gift);
	await expect(row(page, 'todo').locator('input:not([type])')).toHaveValue(todo);
	await expect(row(page, 'note').locator('input:not([type])')).toHaveValue(
		`${first} zieht nach Bern`
	);
	// Everyone is known: each row names the person, none waits for a pick.
	await expect(proposals(page).locator('[data-proposal-person]')).toHaveCount(3);
	await expect(proposals(page).locator('[data-proposal-open]')).toHaveCount(0);

	// The moment links nobody with @, yet Save is not held back: it goes to the person recognised.
	await takeAll(page);

	await expectOnPage(page, url, [
		['[data-testid="gift-ideas"]', gift],
		['#section-todos', todo],
		['#section-notes', `${first} zieht nach Bern`]
	]);
	await expect(page.locator('#section-story')).toContainText(gift);
});

test('an open name cannot be filed until it is settled, then it files on the person picked', async ({
	page
}) => {
	const { first, url } = await addOwnPerson(page);
	const stranger = `Zorb${runLetters()}`;
	await sortOnHome(page, `${stranger} zieht nach Thun.`);

	const open = proposals(page).locator(`[data-proposal-open="${stranger}"]`);
	await expect(open).toBeVisible();
	await expect(keep(page, `${stranger} zieht nach Thun`)).toBeDisabled();
	await expect(proposals(page).getByText('Pick who is meant first')).toBeVisible();
	// Nobody is named yet, so the moment has no one to go to.
	await expect(primary(page)).toBeDisabled();

	await open.click();
	await proposals(page).getByRole('searchbox', { name: 'Find someone' }).fill(first);
	await proposals(page)
		.getByRole('button', { name: new RegExp(first) })
		.click();

	await expect(open).toHaveCount(0);
	await expect(proposals(page).locator('[data-proposal-person]')).toHaveCount(1);
	await expect(keep(page, `${stranger} zieht nach Thun`)).toBeChecked();
	await takeAll(page);

	await expectOnPage(page, url, [['#section-notes', `${stranger} zieht nach Thun`]]);
});

test('the primary counts what is ticked, and Tick all brings back Take all', async ({ page }) => {
	await sortOnHome(page, 'Sandra wünscht sich ein Klavier. Erinnern: Notenbuch schicken.');
	await expect(primary(page)).toHaveText(/^\s*Take all/);
	await expect(proposals(page).getByRole('button', { name: 'Tick all' })).toHaveCount(0);

	await keep(page, 'ein Klavier').uncheck();
	// The moment and the to-do.
	await expect(primary(page)).toHaveText(/^\s*Save 2 items/);
	await proposals(page).getByRole('button', { name: 'Tick all' }).click();
	await expect(keep(page, 'ein Klavier')).toBeChecked();
	await expect(primary(page)).toHaveText(/^\s*Take all/);
});

test('editing the text marks the suggestions stale until they are sorted again', async ({
	page
}) => {
	const text = 'Sandra wünscht sich ein Klavier.';
	await sortOnHome(page, text);
	const stale = proposals(page).getByRole('status');

	// Spaces at the ends are no change.
	await field(page).fill(`${text}  `);
	await expect(stale).toHaveCount(0);
	await expect(keep(page, 'ein Klavier')).toBeEnabled();

	await field(page).fill('Sandra wünscht sich eine Geige.');
	await expect(stale).toHaveText(/The text changed/);
	await expect(keep(page, 'ein Klavier')).toBeDisabled();
	// What is stale is never filed: the primary counts the moment alone.
	await expect(primary(page)).toHaveText(/^\s*Save/);
	await expect(primary(page)).not.toHaveText(/Take all|items/);

	await stale.getByRole('button', { name: 'Sort it out again' }).click();
	await expect(stale).toHaveCount(0);
	await expect(keep(page, 'eine Geige')).toBeChecked();
	await expect(keep(page, 'ein Klavier')).toHaveCount(0);
});

test('a private moment files its suggestions privately, and the other member sees only the shared one', async ({
	page,
	browser
}) => {
	const { first, url } = await addOwnPerson(page);
	const shared = `Handschuhe ${runLetters()}`;
	const secret = `Uhr ${runLetters()}`;

	await sortOnHome(page, `${first} wünscht sich ${shared}.`);
	await takeAll(page);
	await sortOnHome(page, `${first} wünscht sich ${secret}.`);
	// The switch's input is visually hidden; its pill takes the click, as a finger's would.
	await composer(page).getByText('Shared', { exact: true }).click();
	await expect(
		composer(page).getByRole('switch', { name: 'Share with household' })
	).not.toBeChecked();
	await takeAll(page);

	await expectOnPage(page, url, [
		['[data-testid="gift-ideas"]', shared],
		['[data-testid="gift-ideas"]', secret]
	]);
	await expect(giftIdea(page, secret)).toContainText('private');
	await expect(giftIdea(page, shared)).not.toContainText('private');

	const nina = await signInAsNina(browser);
	await nina.goto(url);
	await appReady(nina);
	await expect(giftIdea(nina, shared)).toHaveCount(1);
	await expect(giftIdea(nina, secret)).toHaveCount(0);
	await nina.context().close();
});

test('Settings shows the configured assistant read only', async ({ page }) => {
	await page.goto('/settings');
	await appReady(page);
	const section = page.getByTestId('assistant-settings');
	await expect(section.getByRole('heading', { name: 'Assistant' })).toBeVisible();
	await expect(section).toContainText('The demo’s scripted stand-in');
	await expect(section).toContainText('Set in the server’s configuration, not here.');
	await expect(section.getByRole('textbox')).toHaveCount(0);
	await expect(section.getByRole('button')).toHaveCount(0);
});

test.describe('on a phone', () => {
	test.use({ viewport: PIXEL_9_PRO, hasTouch: true });

	test('the suggestions are the sheet’s second step, and ‹ Text goes back to the field', async ({
		page
	}) => {
		await page.locator('nav').getByRole('link', { name: 'Write a moment' }).click();
		const sheet = page.getByTestId('compose-sheet');
		await expect(sheet).toBeVisible();
		await field(page).fill('Sandra wünscht sich ein Klavier. Erinnern: Notenbuch schicken.');
		await sheet.getByTestId('sort-it-out').click();

		await expect(sheet.getByTestId('composer-proposals')).toBeVisible();
		await expect(field(page)).toBeHidden();
		// The moment's row quotes the text.
		await expect(sheet.getByTestId('composer-proposals')).toContainText('Sandra wünscht sich');

		await sheet.getByRole('button', { name: 'Text', exact: true }).click();
		await expect(field(page)).toBeVisible();
		await expect(sheet.getByTestId('composer-proposals')).toBeHidden();
		await sheet.getByRole('button', { name: 'Suggestions (2)' }).click();
		await expect(sheet.getByTestId('composer-proposals')).toBeVisible();
	});
});
