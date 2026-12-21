import { expect, test, type Browser, type Locator, type Page } from './test';
import { DEMO_ADMIN_PASSWORD, DEMO_MEMBER_EMAIL } from '../src/lib/server/db/demo-constants';
import { DEMO_TOO_SLOW_CUE } from '../src/lib/server/assistant/demo-model';
import { addPerson, appReady, mention, signIn } from './app';

// *Sort it out* (docs/dev/02 §2.28.1–§2.28.4) and its Settings section (§2.28.7) against the scripted stand-in; each saving case adds its own person.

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

/** *Moment saved* comes once the rows are kept on the device, so a later page load cannot cut their keeping short. */
async function takeAll(page: Page): Promise<void> {
	await expect(primary(page)).toHaveText(/^\s*Take all/);
	await primary(page).click();
	await expect(page.getByTestId('toasts').getByText('Moment saved', { exact: true })).toBeVisible();
	await expect(proposals(page)).toHaveCount(0);
	await expect(field(page)).toHaveValue('');
}

/** The rows are filed through the outbox one after another; the page shows them all once the last is there. */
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

/** An anonymised shop order as pasted: each product listed twice between delivery and return lines. */
function pastedOrder(intro: string, books: readonly string[]): string {
	return [
		`${intro} zu ihrem Geburtstagsfest Zugestellt: 17. Dezember`,
		'Die Sendung wurde im Briefkasten zugestellt.',
		...books.flatMap((book) => [
			` ${book} (1)`,
			`${book} (1)`,
			'Widerruf, Rückgabe oder Ersatz: Berechtigt bis zum 15. Januar 2051',
			'Nochmals kaufen'
		])
	].join('\n');
}

/** Two book titles no other attempt shares. */
const twoBooks = () => [
	`Anissa - Tome 1 La naissance d’une peste ${runLetters()}`,
	`Mistinguette - tome 3 La reine du collège ${runLetters()}`
];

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

test('a pasted shop order given today files one given gift per book, for the birthday, and nothing of the shop’s lines', async ({
	page
}, testInfo) => {
	const { first, url } = await addOwnPerson(page);
	const books = twoBooks();
	await page.goto('/');
	await appReady(page);
	await field(page).fill('Folgende Bücher schenken wir heute ');
	await mention(page, first, new RegExp(`^${first} Sorter`));
	// As pasted: the whole order in one go, its line breaks kept.
	await page.keyboard.insertText(pastedOrder('', books));
	await sortButton(page).click();
	await expect(proposals(page)).toBeVisible();

	const given = proposals(page).locator('[data-proposal="gift"][data-given]');
	await expect(proposals(page).locator('[data-proposal]')).toHaveCount(2);
	await expect(given).toHaveCount(2);
	for (const [at, book] of books.entries()) {
		await expect(given.nth(at).locator('input:not([type])')).toHaveValue(book);
		await expect(given.nth(at)).toContainText('Gift · Given on 15 June 2050 · Birthday');
	}
	await composer(page).screenshot({ path: testInfo.outputPath('desktop-given-gifts.png') });

	await takeAll(page);
	await expect(async () => {
		await page.goto(url);
		await appReady(page);
		const card = page.locator('#section-gifts');
		await card.getByRole('tab', { name: 'Given' }).click();
		for (const book of books)
			await expect(card.getByRole('tabpanel').getByText(book)).toBeVisible({ timeout: 1000 });
	}).toPass();
	const panel = page.locator('#section-gifts').getByRole('tabpanel');
	await expect(panel).toContainText('Birthday');
	await expect(panel).not.toContainText('Nochmals kaufen');
	// Given, not wished for: no idea was filed.
	await page.locator('#section-gifts').getByRole('tab', { name: 'Ideas' }).click();
	for (const book of books)
		await expect(page.getByTestId('gift-ideas').getByText(book)).toHaveCount(0);
});

test('a journal line listing gifts a person received files each as given today, the amount and the giver kept in its title', async ({
	page
}, testInfo) => {
	const { first, url } = await addOwnPerson(page);
	const titles = ['YB-Tshirt', '50.- Metro Gutschein', 'YB Autogrammkarte von Spielername'];
	await page.goto('/');
	await appReady(page);
	await field(page).fill('Heute hat ');
	await mention(page, first, new RegExp(`^${first} Sorter`));
	await page.keyboard.insertText(
		' ein YB-Tshirt und 50.- Metro Gutschein und eine YB Autogrammkarte von Spielername erhalten'
	);
	await sortButton(page).click();
	await expect(proposals(page)).toBeVisible();

	const given = proposals(page).locator('[data-proposal="gift"][data-given]');
	await expect(proposals(page).locator('[data-proposal]')).toHaveCount(3);
	await expect(given).toHaveCount(3);
	for (const [at, title] of titles.entries()) {
		await expect(given.nth(at).locator('input:not([type])')).toHaveValue(title);
		await expect(given.nth(at)).toContainText('Gift · Given on 15 June 2050');
		await expect(given.nth(at).locator('[data-proposal-person]')).toContainText(first);
	}
	await expect(proposals(page).locator('[data-proposal-open]')).toHaveCount(0);
	await composer(page).screenshot({ path: testInfo.outputPath('desktop-received-gifts.png') });

	await takeAll(page);
	await expect(async () => {
		await page.goto(url);
		await appReady(page);
		const card = page.locator('#section-gifts');
		await card.getByRole('tab', { name: 'Given' }).click();
		for (const title of titles)
			await expect(card.getByRole('tabpanel').getByText(title)).toBeVisible({ timeout: 1000 });
	}).toPass();
});

test('a gift one person gave another files on the one who got it, with the other as its giver', async ({
	page
}, testInfo) => {
	const recipient = await addOwnPerson(page);
	const giver = await addOwnPerson(page);
	const cards = `Pokemon-Karten ${runLetters()}`;
	await page.goto('/');
	await appReady(page);
	// The giver is named first: the scripted model files it on the first name, as the reported small model did.
	await field(page).fill('Gestern hat ');
	await mention(page, giver.first, new RegExp(`^${giver.first} Sorter`));
	await page.keyboard.insertText(' der ');
	await mention(page, recipient.first, new RegExp(`^${recipient.first} Sorter`));
	await page.keyboard.insertText(` ${cards} geschenkt`);
	await sortButton(page).click();
	await expect(proposals(page)).toBeVisible();

	const gift = proposals(page).locator('[data-proposal="gift"][data-given]');
	await expect(gift).toHaveCount(1);
	await expect(gift.locator('input:not([type])')).toHaveValue(cards);
	await expect(gift.locator('[data-proposal-person]')).toContainText(recipient.first);
	await expect(gift.locator('[data-proposal-person]')).not.toContainText(giver.first);
	await expect(gift).toContainText(
		new RegExp(`Gift\\s·\\sGiven on 14 June 2050 · from ${giver.first} Sorter`)
	);
	await composer(page).screenshot({ path: testInfo.outputPath('desktop-handed-gift.png') });

	await takeAll(page);
	await expect(async () => {
		await page.goto(recipient.url);
		await appReady(page);
		const card = page.locator('#section-gifts');
		await card.getByRole('tab', { name: 'Given' }).click();
		await expect(card.getByRole('tabpanel').getByText(cards)).toBeVisible({ timeout: 1000 });
	}).toPass();
	await expect(page.locator('#section-gifts').getByRole('tabpanel')).toContainText(giver.first);
	// Nothing landed on the giver.
	await page.goto(giver.url);
	await appReady(page);
	await expect(page.locator('#section-gifts')).not.toContainText(cards);
});

test('a text of person facts proposes a birthday and a school stage with the moment unticked, and Save files only them', async ({
	page
}, testInfo) => {
	const { first, url } = await addOwnPerson(page);
	await sortOnHome(
		page,
		`${first} hat am 17. Oktober Geburtstag, ist jetzt 5 Jahre alt und im 1. Kindergartenjahr.`
	);

	await expect(proposals(page).locator('[data-proposal]')).toHaveCount(2);
	// 15 June 2050, the birthday still to come: five years old means born in 2044.
	await expect(row(page, 'birthday')).toContainText('Birthday');
	await expect(row(page, 'birthday')).toContainText('17 October 2044');
	await expect(row(page, 'school').locator('input:not([type])')).toHaveValue(
		'1. Kindergartenjahr (2049/50)'
	);
	await expect(page.getByTestId('proposal-moment')).not.toBeChecked();
	await expect(primary(page)).toHaveText(/^\s*Save 2 items/);
	await composer(page).screenshot({ path: testInfo.outputPath('desktop-person-facts.png') });

	await primary(page).click();
	await expect(
		page.getByTestId('toasts').getByText('2 items saved', { exact: true })
	).toBeVisible();
	await expect(proposals(page)).toHaveCount(0);
	await expect(field(page)).toHaveValue('');

	await expectOnPage(page, url, [
		['main', '1. Kindergartenjahr (2049/50)'],
		['main', '17 October 2044']
	]);
	// No moment was written: the person's story stays empty of the text.
	await expect(page.locator('#section-story')).not.toContainText('Kindergartenjahr');

	// Told again a year on, the known birthday is not proposed and the school stage shows what it replaces.
	await sortOnHome(page, `${first} ist jetzt 5 Jahre alt und in der 2. Klasse.`);
	await expect(proposals(page).locator('[data-proposal]')).toHaveCount(1);
	await expect(row(page, 'school').getByTestId('proposal-previous')).toHaveText(
		'was: 1. Kindergartenjahr (2049/50)'
	);
	await composer(page).screenshot({
		path: testInfo.outputPath('desktop-person-facts-replaces.png')
	});
	// Ticking the moment brings back Take all.
	await page.getByTestId('proposal-moment').check();
	await expect(primary(page)).toHaveText(/^\s*Take all/);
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

/** Holds every *Sort it out* request until `release`, counting them: the model's wait made deterministic. */
async function holdSorting(
	page: Page
): Promise<{ sent: () => number; routed: Promise<void>; release: () => void }> {
	let sent = 0;
	let release = () => {};
	let routedOnce = () => {};
	const routed = new Promise<void>((resolve) => (routedOnce = resolve));
	const held = new Promise<void>((resolve) => (release = resolve));
	await page.route(
		(url) => url.search === '?/sortItOut',
		async (route) => {
			sent++;
			routedOnce();
			await held;
			// A cancelled request is gone by then; there is nothing left to continue.
			await route.continue().catch(() => {});
		}
	);
	return { sent: () => sent, routed, release };
}

const sortStatus = (page: Page) => page.getByTestId('sort-status');
const SLOW_HINT = /Still reading · 5 s\. A local model can take up to a minute\./;
/** The status line's slow hint shows from five seconds on (`SLOW_HINT_AFTER_MS`). */
const SLOW_AFTER_MS = 5000;

test('while Sort it out waits, the button is busy, the status line says so and later that a local model is slow, and a second tap sends nothing', async ({
	page
}, testInfo) => {
	await page.clock.install();
	const sorting = await holdSorting(page);
	await page.goto('/');
	await appReady(page);
	await field(page).fill('Sandra wünscht sich ein Klavier.');
	await sortButton(page).click();

	await expect(sortButton(page)).toHaveText(/Sorting it out…/);
	await expect(sortButton(page)).toHaveAttribute('aria-busy', 'true');
	await expect(sortStatus(page)).toHaveText(/The assistant is reading your text\./);
	await sorting.routed;
	// The text stays the member's while it reads.
	await expect(field(page)).toBeEditable();

	await expect(sortButton(page)).toBeDisabled();
	// A finger still lands on a button marked disabled only for assistive tech.
	await sortButton(page).click({ force: true });
	await page.clock.runFor(SLOW_AFTER_MS);
	await expect(sortStatus(page)).toHaveText(SLOW_HINT);
	await composer(page).screenshot({ path: testInfo.outputPath('desktop-waiting.png') });

	sorting.release();
	await expect(keep(page, 'ein Klavier')).toBeChecked();
	await expect(sortStatus(page)).toHaveCount(0);
	await expect(sortButton(page)).toHaveText(/Sort it out/);
	// The second tap came while the first was held, so a second request would have been counted before this answer.
	expect(sorting.sent()).toBe(1);
});

test('Cancel stops waiting: the request is aborted, the text stays and nothing is said', async ({
	page
}) => {
	const sorting = await holdSorting(page);
	await page.goto('/');
	await appReady(page);
	const text = 'Sandra wünscht sich eine Geige.';
	await field(page).fill(text);
	await sortButton(page).click();
	await expect(sortStatus(page)).toBeVisible();

	const aborted = page.waitForEvent('requestfailed', (request) =>
		request.url().endsWith('?/sortItOut')
	);
	await sortStatus(page).getByRole('button', { name: 'Cancel sorting it out' }).click();
	await aborted;

	await expect(sortStatus(page)).toHaveCount(0);
	await expect(sortButton(page)).toHaveText(/Sort it out/);
	await expect(sortButton(page)).toBeEnabled();
	await expect(page.getByTestId('sort-failed')).toHaveCount(0);
	await expect(proposals(page)).toHaveCount(0);
	await expect(field(page)).toHaveValue(text);
	sorting.release();
});

test('a model too slow for the timeout says so, Try again asks again, and Save without suggestions saves the moment', async ({
	page
}, testInfo) => {
	const { first, url } = await addOwnPerson(page);
	await page.goto('/');
	await appReady(page);
	await mention(page, first, new RegExp(`^${first} Sorter`));
	const words = `hat Geburtstag ${runLetters()}`;
	await field(page).pressSequentially(` ${words} ${DEMO_TOO_SLOW_CUE}`);
	await sortButton(page).click();

	const failed = page.getByTestId('sort-failed');
	await expect(failed.getByRole('alert')).toHaveText('The assistant took too long to answer.');
	await composer(page).screenshot({ path: testInfo.outputPath('desktop-timed-out.png') });
	const askedAgain = page.waitForRequest((request) => request.url().endsWith('?/sortItOut'));
	await failed.getByRole('button', { name: 'Try again' }).click();
	await askedAgain;
	await expect(failed.getByRole('alert')).toHaveText('The assistant took too long to answer.');

	await failed.getByRole('button', { name: 'Save without suggestions' }).click();
	await expect(page.getByTestId('toasts').getByText('Moment saved', { exact: true })).toBeVisible();
	await expect(field(page)).toHaveValue('');
	await expect(failed).toHaveCount(0);
	await expectOnPage(page, url, [['#section-story', words]]);
});

test('Try again sends nothing once the field is empty', async ({ page }) => {
	await page.goto('/');
	await appReady(page);
	await field(page).fill(`Sandra wünscht sich ein Klavier. ${DEMO_TOO_SLOW_CUE}`);
	await sortButton(page).click();
	const failed = page.getByTestId('sort-failed');
	await expect(failed.getByRole('alert')).toHaveText('The assistant took too long to answer.');
	await expect(failed.getByRole('button', { name: 'Try again' })).toBeEnabled();

	await field(page).fill('');
	await expect(failed.getByRole('button', { name: 'Try again' })).toBeDisabled();
	await expect(sortButton(page)).toBeDisabled();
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

test.describe('on a 390 px phone', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

	test('the sheet shows the busy button and the status line, and the field stays readable', async ({
		page
	}, testInfo) => {
		await page.clock.install();
		const sorting = await holdSorting(page);
		await page.goto('/');
		await appReady(page);
		await page.locator('nav').getByRole('link', { name: 'Write a moment' }).click();
		const sheet = page.getByTestId('compose-sheet');
		await field(page).fill('Sandra wünscht sich ein Klavier. Erinnern: Notenbuch schicken.');
		await sheet.getByTestId('sort-it-out').click();

		await expect(sheet.getByTestId('sort-it-out')).toHaveText(/Sorting it out…/);
		await page.clock.runFor(SLOW_AFTER_MS);
		await expect(sheet.getByTestId('sort-status')).toHaveText(SLOW_HINT);
		await expect(sheet.getByTestId('sort-status')).toBeInViewport();
		await expect(field(page)).toBeVisible();
		await sheet.screenshot({ path: testInfo.outputPath('phone-waiting.png') });

		sorting.release();
		await expect(sheet.getByTestId('composer-proposals')).toBeVisible();
		expect(sorting.sent()).toBe(1);
	});

	test('the given gifts of a pasted order read as given in the sheet’s suggestions', async ({
		page
	}, testInfo) => {
		const { first } = await addOwnPerson(page);
		await page.goto('/');
		await appReady(page);
		await page.locator('nav').getByRole('link', { name: 'Write a moment' }).click();
		const sheet = page.getByTestId('compose-sheet');
		await field(page).fill(pastedOrder(`Folgende Bücher schenken wir heute ${first}`, twoBooks()));
		await sheet.getByTestId('sort-it-out').click();

		const given = sheet.locator('[data-proposal="gift"][data-given]');
		await expect(given).toHaveCount(2);
		await expect(given.first()).toContainText('Gift · Given on 15 June 2050 · Birthday');
		await sheet.screenshot({ path: testInfo.outputPath('phone-given-gifts.png') });
	});
});
