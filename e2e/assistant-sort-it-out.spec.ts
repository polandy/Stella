import { expect, test, type Browser, type Locator, type Page } from './test';
import { DEMO_ADMIN_PASSWORD, DEMO_MEMBER_EMAIL } from '../src/lib/server/db/demo-constants';
import { DEMO_TOO_SLOW_CUE } from '../src/lib/server/assistant/demo-model';
import { addPerson, appReady, mention, pickPerson, signIn } from './app';

// *Sort it out* (docs/dev/02 §2.28.1–§2.28.4) and its Settings section (§2.28.7) against the scripted stand-in; each saving case adds its own person.

const PIXEL_9_PRO = { width: 412, height: 915 };

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** A new person whose first name only this case says; returns their name and their page's address. */
async function addOwnPerson(
	page: Page,
	first = `Quill${runLetters()}`
): Promise<{ first: string; last: string; url: string }> {
	const last = `Sorter${runLetters()}`;
	await addPerson(page, first, last);
	return { first, last, url: page.url() };
}

const field = (page: Page) => page.getByLabel('What happened?');
const sortButton = (page: Page) => page.getByTestId('sort-it-out');
const proposals = (page: Page) => page.getByTestId('composer-proposals');
const row = (page: Page, kind: string) => proposals(page).locator(`[data-proposal="${kind}"]`);
const composer = (page: Page) => page.locator('form', { has: sortButton(page) });
const primary = (page: Page) => composer(page).getByRole('button', { name: /^(Take all|Save)/ });
const keep = (page: Page, text: string) =>
	proposals(page).getByRole('checkbox', { name: `Save: ${text}` });

/** The field holding a row's title. */
const titleOf = (of: Locator) => of.getByRole('textbox', { name: 'Text of the suggestion' });

/** The whole title shows: nothing of it is cut off sideways or below. */
const readsInFull = (title: Locator) =>
	title.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight);

/** The day a given gift's row would be filed on; the suite's today is 15 June 2050. */
const dayOf = (gift: Locator) => gift.getByTestId('proposal-day');
const GIVEN_TODAY = /Wed,? 15 June 2050 · today/;

/** The person's *Given* tab once the gift is there. */
async function givenTab(page: Page, url: string, title: string): Promise<Locator> {
	const card = page.locator('#section-gifts');
	await expect(async () => {
		await page.goto(url);
		await appReady(page);
		await card.getByRole('tab', { name: 'Given' }).click();
		await expect(card.getByRole('tabpanel').getByText(title)).toBeVisible({ timeout: 1000 });
	}).toPass();
	return card.getByRole('tabpanel');
}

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

/** A whole name with two typing slips: the first letters swapped and one dropped from the last name. */
const mistyped = ({ first, last }: { first: string; last: string }) =>
	`${first[1].toUpperCase()}${first[0].toLowerCase()}${first.slice(2)} ${last.replace('Sorter', 'Sortr')}`;

/** Links the person on `url` to `other`, so their line under a name says so. */
async function knows(page: Page, url: string, other: string): Promise<void> {
	await page.goto(url);
	await appReady(page);
	await page.getByRole('button', { name: 'Add relationship' }).click();
	const form = page.locator('form[action="?/addRelationship"]');
	await form.locator('select[name=typeChoice]').selectOption({ label: 'Knows' });
	await pickPerson(form.getByLabel('Person'), other);
	await form.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(
		page.getByTestId('relationship-list').locator('li').filter({ hasText: other })
	).toBeVisible();
}

/** Nothing scrolls sideways and nothing reaches past the viewport. */
async function expectFitsWidth(page: Page): Promise<void> {
	const { scrolls, past } = await page.evaluate(() => {
		const width = document.documentElement.clientWidth;
		return {
			scrolls: document.documentElement.scrollWidth > width,
			past: [...document.body.querySelectorAll('*')]
				.filter((el) => el.checkVisibility() && el.getBoundingClientRect().right > width + 1)
				.map((el) => `${el.tagName} ${el.getAttribute('class') ?? ''}`)
		};
	});
	expect(scrolls).toBe(false);
	expect(past).toEqual([]);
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
	await expect(titleOf(row(page, 'gift'))).toHaveValue(gift);
	await expect(titleOf(row(page, 'todo'))).toHaveValue(todo);
	await expect(titleOf(row(page, 'note'))).toHaveValue(`${first} zieht nach Bern`);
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
		await expect(titleOf(given.nth(at))).toHaveValue(book);
		await expect(given.nth(at)).toContainText('Gift · Birthday');
		await expect(dayOf(given.nth(at))).toContainText(GIVEN_TODAY);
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
		await expect(titleOf(given.nth(at))).toHaveValue(title);
		await expect(dayOf(given.nth(at))).toContainText(GIVEN_TODAY);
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
	await field(page).fill('Gestern hat ');
	await mention(page, giver.first, new RegExp(`^${giver.first} Sorter`));
	await page.keyboard.insertText(' der ');
	await mention(page, recipient.first, new RegExp(`^${recipient.first} Sorter`));
	await page.keyboard.insertText(` ${cards} geschenkt`);
	await sortButton(page).click();
	await expect(proposals(page)).toBeVisible();

	const gift = proposals(page).locator('[data-proposal="gift"][data-given]');
	await expect(gift).toHaveCount(1);
	await expect(titleOf(gift)).toHaveValue(cards);
	await expect(gift.locator('[data-proposal-person]')).toContainText(recipient.first);
	await expect(gift.locator('[data-proposal-person]')).not.toContainText(giver.first);
	await expect(gift.locator('[data-proposal-from]')).toContainText(`from ${giver.first} Sorter`);
	await expect(dayOf(gift)).toContainText(/Tue,? 14 June 2050 · yesterday/);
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

test('a gift for Christmas files on the nearest Christmas from the giver named, its year put right by a chip and its day by the field', async ({
	page
}, testInfo) => {
	const recipient = await addOwnPerson(page);
	const giver = await addOwnPerson(page);
	const title = `Die unendliche Geschichte ${runLetters()}`;
	await sortOnHome(
		page,
		`${giver.first} ${giver.last} hat zu Weihnachten ${recipient.first} das Buch ${title} geschenkt`
	);

	const gift = proposals(page).locator('[data-proposal="gift"][data-given]');
	await expect(gift).toHaveCount(1);
	await expect(titleOf(gift)).toHaveValue(title);
	await expect(gift.locator('[data-proposal-person]')).toContainText(recipient.first);
	await expect(gift).toContainText('Gift · Christmas');
	await expect(gift.locator('[data-proposal-from]')).toHaveText(
		`from ${giver.first} ${giver.last}`
	);
	// 24 December 2049 is 173 days gone, the next one 192 days off.
	await expect(dayOf(gift)).toContainText(/Fri,? 24 December 2049 · 6 months ago/);
	const years = gift.getByRole('group', { name: 'Year' }).getByRole('button');
	await expect(years).toHaveText(['2048', '2049', '2050']);
	await expect(years.nth(1)).toHaveAttribute('aria-pressed', 'true');
	await composer(page).screenshot({ path: testInfo.outputPath('desktop-christmas-gift.png') });

	await years.nth(2).click();
	await expect(dayOf(gift)).toContainText(/Sat,? 24 December 2050 · in 192 days/);
	await expect(years.nth(2)).toHaveAttribute('aria-pressed', 'true');
	await expect(years.nth(1)).toHaveAttribute('aria-pressed', 'false');

	await gift.getByRole('button', { name: 'Pick another date' }).click();
	const picker = gift.getByRole('group', { name: 'Date', exact: true });
	await picker.getByLabel('Day', { exact: true }).fill('26');
	await expect(dayOf(gift)).toContainText(/Mon,? 26 December 2050/);

	await takeAll(page);
	const panel = await givenTab(page, recipient.url, title);
	// A coming day is given all the same, in the words the card always uses.
	await expect(panel).toContainText('26 December 2050');
	await expect(panel).toContainText('Christmas');
	await expect(panel).toContainText(giver.first);
});

test('a gift whose giver could be two people waits for the pick, then files from the one picked', async ({
	page
}, testInfo) => {
	const recipient = await addOwnPerson(page);
	const one = await addOwnPerson(page);
	const other = await addOwnPerson(page, one.first);
	const title = `Momo ${runLetters()}`;
	await sortOnHome(
		page,
		`${one.first} hat zu Weihnachten ${recipient.first} das Buch ${title} geschenkt. Erinnern: ${recipient.first} anrufen.`
	);

	const open = proposals(page).locator('[data-proposal-giver]');
	await expect(open).toHaveText(new RegExp(`from ${one.first}`));
	await expect(keep(page, title)).toBeDisabled();
	await expect(keep(page, title)).not.toBeChecked();
	await expect(proposals(page).getByText('Pick who is meant first')).toBeVisible();
	// The moment and the to-do: the gift is not counted while its giver is open.
	await expect(primary(page)).toHaveText(/^\s*Save 2 items/);

	await open.click();
	await composer(page).screenshot({ path: testInfo.outputPath('desktop-open-giver.png') });
	// The one who gets the gift is not offered as its giver, or the giver would vanish.
	const whoGives = composer(page);
	await whoGives.getByRole('button', { name: 'Find someone else' }).click();
	const search = whoGives.getByRole('searchbox', { name: 'Find someone' });
	await search.fill(`${recipient.first} ${recipient.last}`);
	await expect(whoGives.getByText('Nobody by that name')).toBeVisible();
	await proposals(page)
		.getByRole('button', { name: `${other.first} ${other.last}`, exact: true })
		.click();
	await expect(open).toHaveCount(0);
	await expect(row(page, 'gift')).toContainText(`from ${other.first} ${other.last}`);
	await expect(keep(page, title)).toBeChecked();

	await takeAll(page);
	const panel = await givenTab(page, recipient.url, title);
	await expect(panel).toContainText(other.first);
});

test('None of these files the gift without a giver', async ({ page }) => {
	const recipient = await addOwnPerson(page);
	const stranger = `Zorb${runLetters()}`;
	const title = `Momo ${runLetters()}`;
	await sortOnHome(
		page,
		`${stranger} hat zu Weihnachten ${recipient.first} das Buch ${title} geschenkt`
	);

	await proposals(page).locator(`[data-proposal-open="${stranger}"]`).click();
	await proposals(page).getByRole('button', { name: 'None of these' }).click();
	await expect(proposals(page).locator('[data-proposal-open]')).toHaveCount(0);
	await expect(row(page, 'gift')).not.toContainText('from');

	await takeAll(page);
	const panel = await givenTab(page, recipient.url, title);
	await expect(panel).not.toContainText(stranger);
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
	await expect(titleOf(row(page, 'school'))).toHaveValue('1. Kindergartenjahr (2049/50)');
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

test('a mistyped whole name finds the person, says what was written, and can be changed', async ({
	page
}) => {
	const recipient = await addOwnPerson(page);
	const giver = await addOwnPerson(page);
	const other = await addOwnPerson(page);
	const title = `Momo ${runLetters()}`;
	const written = mistyped(giver);
	await sortOnHome(
		page,
		`${written} hat zu Weihnachten ${recipient.first} das Buch ${title} geschenkt`
	);

	const chip = row(page, 'gift').locator('[data-proposal-from]');
	await expect(chip).toContainText(`from ${giver.first} ${giver.last}`);
	await expect(chip).toContainText(`You wrote “${written}”`);
	await expect(keep(page, title)).toBeChecked();

	await chip.click();
	await proposals(page).getByRole('button', { name: 'Find someone else' }).click();
	await proposals(page).getByRole('searchbox', { name: 'Find someone' }).fill(other.first);
	await proposals(page)
		.getByRole('button', { name: `${other.first} ${other.last}`, exact: true })
		.click();
	await expect(chip).toHaveText(`from ${other.first} ${other.last}`);

	await takeAll(page);
	const panel = await givenTab(page, recipient.url, title);
	await expect(panel).toContainText(other.first);
	await expect(panel).not.toContainText(giver.first);
});

test('two people of one first name are told apart by their lines, and a settled one can be changed', async ({
	page
}) => {
	const friend = await addOwnPerson(page);
	const one = await addOwnPerson(page);
	const two = await addOwnPerson(page, one.first);
	await knows(page, one.url, `${friend.first} ${friend.last}`);
	const note = `${one.first} zieht nach Thun`;
	await sortOnHome(page, `${note}.`);

	const open = proposals(page).locator(`[data-proposal-open="${one.first}"]`);
	await expect(keep(page, note)).toBeDisabled();
	await open.click();
	const option = (person: { last: string }) =>
		proposals(page).getByRole('button', { name: new RegExp(person.last) });
	await expect(option(one)).toContainText(`Knows ${friend.first} ${friend.last}`);
	await expect(option(two)).not.toContainText('Knows');
	await option(one).click();

	const chip = proposals(page).locator('[data-proposal-person]');
	await expect(chip).toContainText(`${one.first} ${one.last}`);
	await expect(chip).toContainText(`Knows ${friend.first} ${friend.last}`);
	await expect(keep(page, note)).toBeChecked();

	await chip.click();
	await expect(option(one).last()).toHaveAttribute('aria-current', 'true');
	await option(two).click();
	await expect(chip).toContainText(`${two.first} ${two.last}`);

	await takeAll(page);
	await expectOnPage(page, two.url, [['#section-notes', note]]);
	await page.goto(one.url);
	await appReady(page);
	await expect(page.locator('#section-notes')).not.toContainText(note);
});

/** The line for a change the assistant cannot make yet. */
const notYet = (page: Page) => proposals(page).getByTestId('proposal-not-yet');

test('a change the assistant cannot make yet is said with a link to the person, and nothing is filed for it', async ({
	page
}) => {
	const { first, last, url } = await addOwnPerson(page);
	const newName = `Neu${runLetters()}`;
	await sortOnHome(page, `${first} heisst jetzt ${newName}.`);

	await expect(notYet(page)).toHaveText(
		`Not possible here yet: change the name of ${first} ${last}`
	);
	// Neither a note nor a to-do stands in for it, and the preview does not claim there was nothing.
	await expect(proposals(page).locator('[data-proposal]')).toHaveCount(0);
	await expect(proposals(page).getByText('Nothing to sort out')).toHaveCount(0);

	await notYet(page)
		.getByRole('link', { name: `change the name of ${first} ${last}` })
		.click();
	await expect(page).toHaveURL(new URL(url).pathname);
	await expect(page.getByRole('heading', { level: 1 })).toContainText(`${first} ${last}`);
	await expect(page.locator('#section-notes')).not.toContainText(newName);
	await expect(page.locator('#section-todos')).not.toContainText(newName);
});

test('Back from the link brings the text and the suggestions back as they were', async ({
	page
}) => {
	const { first, last, url } = await addOwnPerson(page);
	const text = `${first} heisst jetzt Neu. ${first} wünscht sich ein Klavier.`;
	await sortOnHome(page, text);
	await proposals(page).getByTestId('proposal-moment').uncheck();
	const day = page.getByRole('button', { name: /^Day:/ });
	await day.click();
	await page.getByRole('menuitemradio', { name: /^Yesterday/ }).click();
	await notYet(page)
		.getByRole('link', { name: `change the name of ${first} ${last}` })
		.click();
	await expect(page).toHaveURL(new URL(url).pathname);

	await page.goBack();
	await expect(field(page)).toHaveValue(text);
	await expect(day).toHaveAccessibleName('Day: Yesterday');
	await expect(keep(page, 'ein Klavier')).toBeChecked();
	await expect(proposals(page).getByTestId('proposal-moment')).not.toBeChecked();
	// One item, so the button counts nothing.
	await expect(primary(page)).toHaveText(/^\s*Save(?! \d)/);

	await primary(page).click();
	await expect(field(page)).toHaveValue('');
	await expectOnPage(page, url, [['#section-gifts', 'ein Klavier']]);
});

test('Back does not reopen an edit of a kept moment, which the device still holds', async ({
	page,
	context
}) => {
	const text = `Schwäne gefüttert ${runLetters()}`;
	await page.goto('/');
	await appReady(page);
	await context.setOffline(true);
	await mention(page, 'Lena', /Lena Brunner/);
	await field(page).pressSequentially(text);
	await primary(page).click();
	const kept = page.getByTestId('outbox').locator('article').filter({ hasText: text });
	await kept.getByRole('button', { name: 'Edit' }).click();
	await expect(field(page)).toHaveValue(new RegExp(text));
	await context.setOffline(false);

	await page.getByRole('link', { name: 'People' }).first().click();
	await expect(page).toHaveURL(/\/contacts$/);
	await page.goBack();
	await expect(page.locator('article').filter({ hasText: text })).toBeVisible();
	await expect(field(page)).toHaveValue('');
});

test('Back between two filters of Home keeps what was typed since', async ({ page }) => {
	await page.goto('/');
	await appReady(page);
	await field(page).fill('Erster Satz.');
	await page
		.getByRole('navigation', { name: 'Filter the stream' })
		.getByRole('link', { name: 'Moments', exact: true })
		.click();
	await expect(page).toHaveURL(/[?&]kind=moment/);
	await field(page).fill('Erster Satz. Zweiter Satz.');

	await page.goBack();
	await expect(page).not.toHaveURL(/kind=/);
	await expect(field(page)).toHaveValue('Erster Satz. Zweiter Satz.');
});

test('a change not possible yet for somebody unknown names them without a link', async ({
	page
}) => {
	const stranger = `Zorb${runLetters()}`;
	await sortOnHome(page, `${stranger} heisst jetzt Neu.`);
	await expect(notYet(page)).toHaveText(`Not possible here yet: change the name of ${stranger}`);
	await expect(notYet(page).getByRole('link')).toHaveCount(0);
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
		await expect(given.first()).toContainText('Gift · Birthday');
		await expect(dayOf(given.first())).toContainText(GIVEN_TODAY);
		await sheet.screenshot({ path: testInfo.outputPath('phone-given-gifts.png') });
	});
});

for (const viewport of [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
]) {
	test.describe(`at ${viewport.width} px`, () => {
		test.use({ viewport, hasTouch: true });

		test('a gift’s day, its date field and the open giver fit the width', async ({
			page
		}, testInfo) => {
			const recipient = await addOwnPerson(page);
			const one = await addOwnPerson(page);
			await addOwnPerson(page, one.first);
			await page.goto('/?compose');
			await appReady(page);
			await field(page).fill(
				`${one.first} hat zu Weihnachten ${recipient.first} das Buch Die unendliche Geschichte geschenkt`
			);
			await sortButton(page).click();
			await expect(proposals(page)).toBeVisible();
			const title = titleOf(row(page, 'gift')).first();
			await expect(title).toHaveValue(/Die unendliche Geschichte/);
			expect(await readsInFull(title)).toBe(true);
			await proposals(page).getByRole('button', { name: 'Pick another date' }).click();
			await proposals(page).locator('[data-proposal-giver]').click();
			await expect(proposals(page).getByRole('button', { name: 'None of these' })).toBeVisible();

			await expectFitsWidth(page);
			await proposals(page).screenshot({
				path: testInfo.outputPath(`proposals-${viewport.width}.png`)
			});
		});

		test('a change not possible yet, beside a suggestion, fits the width', async ({
			page
		}, testInfo) => {
			const { first, last } = await addOwnPerson(page);
			await page.goto('/?compose');
			await appReady(page);
			await field(page).fill(`${first} heisst jetzt Neu. ${first} wünscht sich ein Klavier.`);
			await sortButton(page).click();
			await expect(notYet(page)).toHaveText(
				`Not possible here yet: change the name of ${first} ${last}`
			);
			await expect(proposals(page).locator('[data-proposal]')).toHaveCount(1);
			await expectFitsWidth(page);
			await proposals(page).screenshot({
				path: testInfo.outputPath(`not-yet-${viewport.width}.png`)
			});

			await notYet(page).getByRole('link').click();
			await expect(page.getByRole('heading', { level: 1 })).toContainText(`${first} ${last}`);
			await page.goBack();
			await expect(proposals(page).locator('[data-proposal]')).toHaveCount(1);
			await expectFitsWidth(page);
		});

		test('a long title wraps and reads in full, and takes no line break', async ({
			page
		}, testInfo) => {
			const { first } = await addOwnPerson(page);
			const gift = `Die gesammelten Reiseberichte aus den Walliser Bergdörfern, illustrierte Ausgabe im Schuber ${runLetters()}`;
			await page.goto('/?compose');
			await appReady(page);
			await field(page).fill(`${first} wünscht sich ${gift}.`);
			await sortButton(page).click();
			const title = titleOf(row(page, 'gift'));
			await expect(title).toHaveValue(gift);
			expect(await readsInFull(title)).toBe(true);
			await expectFitsWidth(page);
			// The phone keyboard offers no line-break key.
			await expect(title).toHaveAttribute('enterkeyhint', 'done');

			// Typed or pasted longer, it grows along; a pasted line break becomes a space.
			await title.fill(`${gift}\nund ${gift}`);
			await expect(title).toHaveValue(`${gift} und ${gift}`);
			expect(await readsInFull(title)).toBe(true);
			await expectFitsWidth(page);
			await proposals(page).screenshot({
				path: testInfo.outputPath(`long-title-${viewport.width}.png`)
			});

			// With everything unticked Save is off, and Enter submits nothing.
			// A tick box sits under its label's tap target, so the tap goes to the label.
			const moment = page.getByTestId('proposal-moment');
			const kept = keep(page, `${gift} und ${gift}`);
			for (const box of [moment, kept]) {
				await box.locator('..').click();
				await expect(box).not.toBeChecked();
			}
			await expect(primary(page)).toBeDisabled();
			// The submit event fires within the key press, so no waiting is needed to count it.
			await page.evaluate(() => {
				document.addEventListener('submit', () => (document.body.dataset.submitted = 'yes'), true);
			});
			await title.press('Enter');
			await expect(page.locator('body')).not.toHaveAttribute('data-submitted');
			await expect(title).toHaveValue(`${gift} und ${gift}`);
			for (const box of [moment, kept]) {
				await box.locator('..').click();
				await expect(box).toBeChecked();
			}

			// Enter saves, as it does from any one-line field.
			await title.press('Enter');
			await expect(
				page.getByTestId('toasts').getByText('Moment saved', { exact: true })
			).toBeVisible();
			await expect(proposals(page)).toHaveCount(0);
		});

		test('a text over 4,000 characters says so, keeps the text and fits the width', async ({
			page
		}, testInfo) => {
			await page.goto('/?compose');
			await appReady(page);
			const text = `Sandra wünscht sich ein Klavier. ${'und so weiter '.repeat(300)}`.trim();
			expect(text.length).toBeGreaterThan(4000);
			await field(page).fill(text);
			await sortButton(page).click();

			const failed = page.getByTestId('sort-failed');
			await expect(failed.getByRole('alert')).toHaveText(
				'Stella can sort at most 4,000 characters. Shorten the text.'
			);
			await expect(field(page)).toHaveValue(text);
			await expect(proposals(page)).toHaveCount(0);
			await expectFitsWidth(page);
			await page.screenshot({ path: testInfo.outputPath(`too-long-${viewport.width}.png`) });
		});

		test('a corrected name, a line under a name and the question about it fit the width', async ({
			page
		}, testInfo) => {
			const friend = await addOwnPerson(page);
			const recipient = await addOwnPerson(page);
			const giver = await addOwnPerson(page);
			await knows(page, giver.url, `${friend.first} ${friend.last}`);
			await page.goto('/?compose');
			await appReady(page);
			await field(page).fill(
				`${mistyped(giver)} hat zu Weihnachten ${recipient.first} das Buch Momo geschenkt`
			);
			await sortButton(page).click();
			const chip = proposals(page).locator('[data-proposal-from]');
			await expect(chip).toContainText('You wrote');
			await expect(chip).toContainText(`Knows ${friend.first}`);
			await chip.click();
			await proposals(page).getByRole('button', { name: 'Find someone else' }).click();

			await expectFitsWidth(page);
			await proposals(page).screenshot({
				path: testInfo.outputPath(`corrected-${viewport.width}.png`)
			});
		});
	});
}
