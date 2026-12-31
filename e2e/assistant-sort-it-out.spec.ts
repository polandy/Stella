import { expect, test, type Browser, type Locator, type Page } from './test';
import { DEMO_TOO_SLOW_CUE } from '../src/lib/server/assistant/demo-model';
import { REPORT_REACHABILITY } from '../src/lib/pwa/reachability';
import {
	addPerson,
	addTag,
	appReady,
	factEditor,
	mention,
	pickPerson,
	releaseSelfClaim,
	sayIAm,
	shutStella,
	signIn,
	signInAsNina,
	chooseStreamFilter
} from './app';
import { LINK, personIdOf, seedHousehold } from './seed';
import { atPhoneLooks, expectFitsWidth } from './width';

// *Sort it out* (docs/dev/02 §2.28.1–§2.28.4) and its Settings section (§2.28.7) against the scripted stand-in; each saving case adds its own person.

const PIXEL_9_PRO = { width: 412, height: 915 };

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

// Twice the letters: the matcher forgives two slips, and these people share a first name.
const surname = () => `Stein${runLetters()}${runLetters()}`;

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
const composer = (page: Page) => page.locator('form', { has: field(page) });
const primary = (page: Page) =>
	composer(page).getByRole('button', { name: /^(Save|Nothing ticked)/ });
const keep = (page: Page, text: string) =>
	proposals(page).getByRole('checkbox', { name: `Save: ${text}` });

/** A row's words, as the button that opens them for editing. */
const titleOf = (of: Locator) =>
	of
		.locator(
			['title', 'fact', 'task', 'label', 'school'].map((name) => `[data-field="${name}"]`).join()
		)
		.locator('[data-value]');

const fieldOf = (of: Locator, name: string) => of.locator(`[data-field="${name}"]`);
/** What a row lets the member tap to correct. */
const valuesOf = (of: Locator) =>
	of.locator('[data-value], [data-proposal-from], [data-proposal-person]');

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
async function sortOnHome(page: Page, text: string, at = '/'): Promise<void> {
	await page.goto(at);
	await appReady(page);
	await field(page).fill(text);
	await sortButton(page).click();
	await expect(proposals(page)).toBeVisible();
}

const saved = (page: Page) => page.getByTestId('change-result');

/** Scrolls to it the way a finger could; what no box scrolls to stays off screen. */
async function expectReachable(target: Locator): Promise<void> {
	await target.scrollIntoViewIfNeeded();
	await expect(target).toBeInViewport({ ratio: 1 });
}
const MOMENT_STAYS = 'The moment stays: the journal entry holds more than this save wrote.';

/** The list counts the moment only once Stella has it, so a later page load cannot cut the save short. */
async function saveAll(page: Page): Promise<void> {
	await expect(primary(page)).toHaveText(/^\s*Save \d+ items?/);
	const label = await primary(page).innerText();
	const count = /Save (\d+) items?/.exec(label)?.[1];
	expect(count, label).toBeDefined();
	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText(new RegExp(`^${count} items? saved$`));
	await expect(proposals(page)).toHaveCount(0);
	await expect(field(page)).toHaveValue('');
}

/** A page load may come before the last write is shown; the page shows them all once it is there. */
async function expectOnPage(
	page: Page,
	url: string,
	expected: readonly (readonly [scope: string, text: string | RegExp])[]
): Promise<void> {
	await expect(async () => {
		await page.goto(url);
		for (const [scope, text] of expected)
			await expect(page.locator(scope).getByText(text)).toBeVisible({ timeout: 1000 });
	}).toPass();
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

const giftIdea = (page: Page, title: string): Locator =>
	page.getByTestId('gift-ideas').locator('li', { hasText: title });

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('Save files the moment and a gift, a to-do and a fact on the person it names', async ({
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
	await expect(titleOf(row(page, 'gift'))).toHaveText(gift);
	await expect(titleOf(row(page, 'todo'))).toHaveText(todo);
	await expect(titleOf(row(page, 'note'))).toHaveText(`${first} zieht nach Bern`);
	// Everyone is known: each row names the person, none waits for a pick.
	await expect(proposals(page).locator('[data-proposal-person]')).toHaveCount(3);
	await expect(proposals(page).locator('[data-proposal-open]')).toHaveCount(0);

	// The moment links nobody with @, yet Save is not held back: it goes to the person recognised.
	await saveAll(page);

	await expectOnPage(page, url, [
		['[data-testid="gift-ideas"]', gift],
		['#section-todos', todo],
		['#section-notes', `${first} zieht nach Bern`]
	]);
	await expect(page.locator('#section-story')).toContainText(gift);
});

test('a pasted shop order given today files one given gift per book, for the birthday, and nothing of the shop’s lines', async ({
	page
}) => {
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
		await expect(titleOf(given.nth(at))).toHaveText(book);
		await expect(given.nth(at)).toContainText('Record a gift');
		await expect(fieldOf(given.nth(at), 'occasion')).toContainText('Birthday');
		await expect(dayOf(given.nth(at))).toContainText(GIVEN_TODAY);
	}

	await saveAll(page);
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
}) => {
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
		await expect(titleOf(given.nth(at))).toHaveText(title);
		await expect(dayOf(given.nth(at))).toContainText(GIVEN_TODAY);
		await expect(given.nth(at).locator('[data-proposal-person]')).toContainText(first);
	}
	await expect(proposals(page).locator('[data-proposal-open]')).toHaveCount(0);

	await saveAll(page);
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
}) => {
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
	await expect(titleOf(gift)).toHaveText(cards);
	await expect(gift.locator('[data-proposal-person]')).toContainText(recipient.first);
	await expect(gift.locator('[data-proposal-person]')).not.toContainText(giver.first);
	await expect(gift.locator('[data-proposal-from]')).toContainText(`${giver.first} Sorter`);
	await expect(dayOf(gift)).toContainText(/Tue,? 14 June 2050 · yesterday/);
	// No occasion is a choice, not a value left to fill in.
	await expect(fieldOf(gift, 'occasion').locator('[data-value]')).toHaveText('None');

	await saveAll(page);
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
}) => {
	const recipient = await addOwnPerson(page);
	const giver = await addOwnPerson(page);
	const title = `Die unendliche Geschichte ${runLetters()}`;
	await sortOnHome(
		page,
		`${giver.first} ${giver.last} hat zu Weihnachten ${recipient.first} das Buch ${title} geschenkt`
	);

	const gift = proposals(page).locator('[data-proposal="gift"][data-given]');
	await expect(gift).toHaveCount(1);
	await expect(titleOf(gift)).toHaveText(title);
	await expect(gift.locator('[data-proposal-person]')).toContainText(recipient.first);
	await expect(fieldOf(gift, 'occasion')).toContainText('Christmas');
	await expect(gift.locator('[data-proposal-from]')).toHaveText(`${giver.first} ${giver.last}`);
	await expect(gift).toContainText(`Appears under “Given” on ${recipient.first}’s page.`);
	// 24 December 2049 is 173 days gone, the next one 192 days off.
	await expect(dayOf(gift)).toContainText(/Fri,? 24 December 2049 · 6 months ago/);
	const years = gift.getByRole('group', { name: 'Year' }).getByRole('button');
	await expect(years).toHaveText(['2048', '2049', '2050']);
	await expect(years.nth(1)).toHaveAttribute('aria-pressed', 'true');

	await years.nth(2).click();
	await expect(dayOf(gift)).toContainText(/Sat,? 24 December 2050 · in 192 days/);
	await expect(years.nth(2)).toHaveAttribute('aria-pressed', 'true');
	await expect(years.nth(1)).toHaveAttribute('aria-pressed', 'false');

	await gift.getByRole('button', { name: 'Pick another date' }).click();
	const picker = gift.getByRole('group', { name: 'Date', exact: true });
	await picker.getByLabel('Day', { exact: true }).fill('26');
	await expect(dayOf(gift)).toContainText(/Mon,? 26 December 2050/);

	await saveAll(page);
	const panel = await givenTab(page, recipient.url, title);
	// A coming day is given all the same, in the words the card always uses.
	await expect(panel).toContainText('26 December 2050');
	await expect(panel).toContainText('Christmas');
	await expect(panel).toContainText(giver.first);
});

test('a gift whose giver could be two people waits for the pick, then files from the one picked', async ({
	page
}) => {
	const recipient = await addOwnPerson(page);
	const one = await addOwnPerson(page);
	const other = await addOwnPerson(page, one.first);
	const title = `Momo ${runLetters()}`;
	await sortOnHome(
		page,
		`${one.first} hat zu Weihnachten ${recipient.first} das Buch ${title} geschenkt. Erinnern: ${recipient.first} anrufen.`
	);

	const open = proposals(page).locator('[data-proposal-giver]');
	await expect(open).toContainText(one.first);
	await expect(keep(page, title)).toBeDisabled();
	await expect(keep(page, title)).not.toBeChecked();
	await expect(row(page, 'gift').getByText('Pick who is meant first.')).toBeVisible();
	// The moment and the to-do: the gift is not counted while its giver is open.
	await expect(primary(page)).toHaveText(/^\s*Save 2 items/);
	await expect(page.getByTestId('open-questions')).toHaveText('1 question open');
	await expect(page.getByTestId('proposal-moment')).toBeChecked();
	await expect(page.getByTestId('proposal-moment-row')).toContainText(
		`and with ${one.first} once you have picked them.`
	);

	await open.click();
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
	await expect(fieldOf(row(page, 'gift'), 'from')).toContainText(`${other.first} ${other.last}`);
	await expect(keep(page, title)).toBeChecked();
	await expect(page.getByTestId('open-questions')).toHaveCount(0);

	await saveAll(page);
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
	await expect(fieldOf(row(page, 'gift'), 'from')).toContainText('Nobody');
	// Ruled out, somebody can still be picked.
	await fieldOf(row(page, 'gift'), 'from').getByRole('button', { name: 'Nobody' }).click();
	await expect(proposals(page).getByRole('searchbox', { name: 'Find someone' })).toBeVisible();

	await saveAll(page);
	const panel = await givenTab(page, recipient.url, title);
	await expect(panel).not.toContainText(stranger);
});

test('a text of person facts proposes a birthday and a school stage with the moment unticked, and Save files only them', async ({
	page
}) => {
	const { first, url } = await addOwnPerson(page);
	await sortOnHome(
		page,
		`${first} hat am 17. Oktober Geburtstag, ist jetzt 5 Jahre alt und im 1. Kindergartenjahr.`
	);

	await expect(proposals(page).locator('[data-proposal]')).toHaveCount(2);
	// 15 June 2050, the birthday still to come: five years old means born in 2044.
	await expect(row(page, 'birthday')).toContainText('Record a birthday');
	await expect(row(page, 'birthday')).toContainText('17 October 2044');
	await expect(titleOf(row(page, 'school'))).toHaveText('1. Kindergartenjahr (2049/50)');
	await expect(page.getByTestId('proposal-moment')).not.toBeChecked();
	await expect(primary(page)).toHaveText(/^\s*Save 2 items/);

	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText('2 items saved');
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
	await expect(row(page, 'school')).toContainText('Change the school');
	await expect(row(page, 'school').getByTestId('proposal-previous')).toHaveText(
		'was 1. Kindergartenjahr (2049/50)'
	);
	await expect(page.getByTestId('proposal-moment-row')).toContainText(
		'A correction only, so this is not ticked.'
	);
	await page.getByTestId('proposal-moment').check();
	await expect(primary(page)).toHaveText(/^\s*Save 2 items/);
});

test('a birthday already on record for a mistyped name is shown unfiled, until another person is picked', async ({
	page
}) => {
	const known = await addOwnPerson(page);
	const other = await addOwnPerson(page);
	await sortOnHome(page, `${known.first} hat am 17. Oktober Geburtstag.`);
	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText('1 item saved');
	await expectOnPage(page, known.url, [['main', '17 October']]);

	await sortOnHome(page, `${mistyped(known)} hat am 17. Oktober Geburtstag.`);
	const birthday = row(page, 'birthday');
	await expect(birthday).toContainText('Already on record – nothing to add.');
	await expect(birthday.getByRole('checkbox')).toBeDisabled();
	await expect(birthday.getByRole('checkbox')).not.toBeChecked();
	await expect(page.getByTestId('proposal-moment')).toBeChecked();

	await birthday.locator('[data-proposal-person]').click();
	await birthday.getByRole('button', { name: 'Find someone else' }).click();
	await birthday.getByRole('searchbox', { name: 'Find someone' }).fill(other.first);
	await birthday.getByRole('button', { name: `${other.first} ${other.last}`, exact: true }).click();
	await expect(birthday.getByRole('checkbox')).toBeChecked();
	await expect(page.getByTestId('proposal-moment')).not.toBeChecked();
});

test('the giver’s list leaves out the person who gets the gift', async ({ page }) => {
	const recipient = await addOwnPerson(page);
	const one = await addOwnPerson(page, recipient.first);
	const other = await addOwnPerson(page, recipient.first);
	// All three share the first name; only the last name says who receives.
	await sortOnHome(page, `${recipient.first} hat ${recipient.last} gestern ein Puzzle geschenkt`);

	await proposals(page).locator('[data-proposal-giver]').click();
	// The row's header names the receiver too, so only the giver's field is searched.
	const option = (person: { last: string }) =>
		fieldOf(row(page, 'gift'), 'from').getByRole('button', { name: new RegExp(person.last) });
	await expect(option(one)).toBeVisible();
	await expect(option(other)).toBeVisible();
	await expect(option(recipient)).toHaveCount(0);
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
	await expect(row(page, 'note').getByText('Pick who is meant first.')).toBeVisible();
	// Nobody is named yet, so the moment has no one to go to.
	await expect(page.getByTestId('proposal-moment')).toBeDisabled();
	await expect(primary(page)).toBeDisabled();
	await expect(primary(page)).toHaveText(/^\s*Nothing ticked/);

	await open.click();
	await proposals(page).getByRole('searchbox', { name: 'Find someone' }).fill(first);
	await proposals(page)
		.getByRole('button', { name: new RegExp(first) })
		.click();

	await expect(open).toHaveCount(0);
	await expect(proposals(page).locator('[data-proposal-person]')).toHaveCount(1);
	await expect(keep(page, `${stranger} zieht nach Thun`)).toBeChecked();
	await saveAll(page);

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
	await expect(chip).toContainText(`${giver.first} ${giver.last}`);
	await expect(fieldOf(row(page, 'gift'), 'from')).toContainText(`You wrote “${written}”`);
	await expect(keep(page, title)).toBeChecked();

	await chip.click();
	await proposals(page).getByRole('button', { name: 'Find someone else' }).click();
	await proposals(page).getByRole('searchbox', { name: 'Find someone' }).fill(other.first);
	await proposals(page)
		.getByRole('button', { name: `${other.first} ${other.last}`, exact: true })
		.click();
	await expect(chip).toHaveText(`${other.first} ${other.last}`);

	await saveAll(page);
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

	await saveAll(page);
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
	const thing = `Kaktus${runLetters()}`;
	await sortOnHome(page, `${first} hat mir einen ${thing} geschenkt.`);

	await expect(notYet(page)).toHaveText(`Not possible here yet: gift from ${first} ${last}`);
	// Neither a note nor a to-do stands in for it, and the preview does not claim there was nothing.
	await expect(proposals(page).locator('[data-proposal]')).toHaveCount(0);
	await expect(proposals(page).getByText('There is nothing to change here')).toHaveCount(0);

	await notYet(page)
		.getByRole('link', { name: /^gift from / })
		.click();
	await expect(page).toHaveURL(new URL(url).pathname);
	await expect(page.getByRole('heading', { level: 1 })).toContainText(`${first} ${last}`);
	await expect(page.locator('#section-notes')).not.toContainText(thing);
	await expect(page.locator('#section-todos')).not.toContainText(thing);
});

test('Back from the link brings the text and the suggestions back as they were', async ({
	page
}) => {
	const { first, url } = await addOwnPerson(page);
	const text = `${first} hat mir einen Kaktus geschenkt. ${first} wünscht sich ein Klavier.`;
	await sortOnHome(page, text);
	await proposals(page).getByTestId('proposal-moment').uncheck();
	const day = page.getByRole('button', { name: /^Day:/ });
	await day.click();
	await page.getByRole('menuitemradio', { name: /^Yesterday/ }).click();
	await notYet(page)
		.getByRole('link', { name: /^gift from / })
		.click();
	await expect(page).toHaveURL(new URL(url).pathname);

	await page.goBack();
	await expect(field(page)).toHaveValue(text);
	await expect(day).toHaveAccessibleName('Day: Yesterday');
	await expect(keep(page, 'ein Klavier')).toBeChecked();
	await expect(proposals(page).getByTestId('proposal-moment')).not.toBeChecked();
	await expect(primary(page)).toHaveText(/^\s*Save 1 item/);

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
	// Shut for the whole case, so the device keeps holding the moment once pages load again.
	await shutStella(page);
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
	await expect(kept).toBeVisible();
	await expect(field(page)).toHaveValue('');
});

test('Back between two filters of Home keeps what was typed since', async ({ page }) => {
	await page.goto('/');
	await appReady(page);
	await field(page).fill('Erster Satz.');
	await chooseStreamFilter(page, 'Moments');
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
	await sortOnHome(page, `${stranger} hat mir einen Kaktus geschenkt.`);
	await expect(notYet(page)).toHaveText(`Not possible here yet: gift from ${stranger}`);
	await expect(notYet(page).getByRole('link')).toHaveCount(0);
});

test('the primary counts what is ticked, down to nothing', async ({ page }) => {
	await sortOnHome(page, 'Sandra wünscht sich ein Klavier. Erinnern: Notenbuch schicken.');
	await expect(primary(page)).toHaveText(/^\s*Save 3 items/);

	await keep(page, 'ein Klavier').uncheck();
	await expect(primary(page)).toHaveText(/^\s*Save 2 items/);
	await keep(page, 'Notenbuch schicken').uncheck();
	await expect(primary(page)).toHaveText(/^\s*Save 1 item/);
	await page.getByTestId('proposal-moment').uncheck();
	await expect(primary(page)).toHaveText(/^\s*Nothing ticked/);
	await expect(primary(page)).toBeDisabled();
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
	await expect(titleOf(row(page, 'gift'))).toBeDisabled();
	// What is stale is never filed: the primary counts the moment alone.
	await expect(primary(page)).toHaveText(/^\s*Save/);
	await expect(primary(page)).not.toHaveText(/item/);

	await stale.getByRole('button', { name: 'Read again' }).click();
	await expect(stale).toHaveCount(0);
	await expect(keep(page, 'eine Geige')).toBeChecked();
	await expect(keep(page, 'ein Klavier')).toHaveCount(0);
});

/** A text with a fact, a wish and a to-do due on Friday, all about `first`. */
const severalAbout = (first: string) =>
	`Kaffee mit ${first}. Sie zieht im Februar nach Basel, wünscht sich ein Fondue-Set, und ich soll ihr bis Freitag das Rezept schicken`;

test('a title, a day and a person are edited in place, a row is left out, and Save files what the rows then say', async ({
	page
}) => {
	const one = await addOwnPerson(page);
	const other = await addOwnPerson(page);
	const gift = `Raclette ${runLetters()}`;
	await sortOnHome(page, severalAbout(one.first));
	await expect(primary(page)).toHaveText(/^\s*Save 4 items/);

	const title = titleOf(row(page, 'gift'));
	const titleInput = row(page, 'gift').getByRole('textbox', { name: 'Title' });
	await title.click();
	await titleInput.fill('Verworfen');
	// Escape puts back what stood there and leaves the composer as it was.
	await titleInput.press('Escape');
	await expect(title).toHaveText('ein Fondue-Set');

	await title.click();
	await titleInput.fill('');
	await expect(row(page, 'gift').getByText('Fill this in')).toBeVisible();
	await expect(row(page, 'gift').getByRole('checkbox')).toBeDisabled();
	await expect(primary(page)).toHaveText(/^\s*Save 3 items/);
	await titleInput.fill(gift);
	await row(page, 'gift').getByRole('button', { name: 'Keep' }).click();
	await expect(title).toHaveText(gift);

	const due = fieldOf(row(page, 'todo'), 'due');
	await expect(due).toContainText(/Fri,? 17 June 2050/);
	await due.locator('[data-value]').click();
	await due.getByLabel('Day', { exact: true }).fill('20');
	await due.getByRole('button', { name: 'Keep' }).click();
	await expect(due).toContainText(/Mon,? 20 June 2050/);

	await row(page, 'gift').locator('[data-proposal-person]').click();
	await row(page, 'gift').getByRole('searchbox', { name: 'Find someone' }).fill(other.first);
	await row(page, 'gift')
		.getByRole('button', { name: `${other.first} ${other.last}`, exact: true })
		.click();
	// Every row that said the name moves with it.
	for (const kind of ['gift', 'todo', 'note'])
		await expect(row(page, kind).locator('[data-proposal-person]')).toContainText(other.first);

	await keep(page, 'Zieht im Februar nach Basel').uncheck();
	await expect(primary(page)).toHaveText(/^\s*Save 3 items/);
	await saveAll(page);

	await expectOnPage(page, other.url, [
		['[data-testid="gift-ideas"]', gift],
		['#section-todos', 'Rezept schicken']
	]);
	await expect(page.locator('#section-todos')).toContainText('Mon, 20 Jun');
	await expect(page.locator('#section-notes')).not.toContainText('Basel');
	await page.goto(one.url);
	await appReady(page);
	await expect(page.locator('#section-gifts')).not.toContainText(gift);
	await expect(page.locator('#section-todos')).not.toContainText('Rezept schicken');
});

test('the occasion is chosen on the row, and the gift is filed with it', async ({ page }) => {
	const recipient = await addOwnPerson(page);
	const giver = await addOwnPerson(page);
	const title = `Momo ${runLetters()}`;
	await sortOnHome(
		page,
		`${giver.first} hat zu Weihnachten ${recipient.first} das Buch ${title} geschenkt`
	);

	const occasion = fieldOf(row(page, 'gift'), 'occasion');
	const value = occasion.locator('[data-value]');
	// A mouse gets the 24 px of WCAG 2.5.8 on every value (docs/dev/05 §5.9).
	for (const target of await valuesOf(row(page, 'gift')).all())
		expect((await target.boundingBox())?.height).toBeGreaterThanOrEqual(24);
	await value.click();
	await occasion.getByRole('button', { name: 'Birthday' }).click();
	await expect(value).toHaveText('Birthday');
	await expect(value).toBeFocused();
	await saveAll(page);

	const given = await givenTab(page, recipient.url, title);
	await expect(given).toContainText('Birthday');
	await expect(given).not.toContainText('Christmas');
});

test('Escape in the occasion editor leaves a title corrected meanwhile as it was written', async ({
	page
}) => {
	const recipient = await addOwnPerson(page);
	const giver = await addOwnPerson(page);
	const title = `Momo ${runLetters()}`;
	await sortOnHome(
		page,
		`${giver.first} hat zu Weihnachten ${recipient.first} das Buch Momo geschenkt`
	);
	const gift = row(page, 'gift');
	const occasion = fieldOf(gift, 'occasion');

	await occasion.locator('[data-value]').click();
	await titleOf(gift).click();
	await gift.getByRole('textbox', { name: 'Title' }).fill(title);
	await gift.getByRole('textbox', { name: 'Title' }).press('Enter');
	await occasion.getByRole('button', { name: 'Christmas' }).press('Escape');

	await expect(occasion.getByRole('group')).toHaveCount(0);
	await expect(titleOf(gift)).toHaveText(title);
	await saveAll(page);
	await expect(await givenTab(page, recipient.url, title)).toContainText('Christmas');
});

test('an editor left open does not come back with the next reading', async ({ page }) => {
	const { first } = await addOwnPerson(page);
	await sortOnHome(page, `${first} wünscht sich ein Klavier.`);
	await titleOf(row(page, 'gift')).click();
	await expect(row(page, 'gift').getByRole('textbox')).toBeVisible();

	await field(page).fill(`${first} wünscht sich eine Geige.`);
	await proposals(page).getByRole('button', { name: 'Read again' }).click();

	await expect(titleOf(row(page, 'gift'))).toHaveText('eine Geige');
	await expect(proposals(page).getByRole('textbox')).toHaveCount(0);
});

test('a row about a private person is saved alone, as a shared moment cannot name them', async ({
	page
}) => {
	const first = `Quill${runLetters()}`;
	const last = `Sorter${runLetters()}`;
	await page.goto('/contacts/new');
	await appReady(page);
	await page.getByLabel('First name').fill(first);
	await page.getByLabel('Last name').fill(last);
	// The switch's input is visually hidden; its pill takes the click, as a finger's would.
	const share = page.getByRole('switch', { name: 'Share with household' });
	await share.locator('xpath=..').click();
	await expect(share).not.toBeChecked();
	await page.getByRole('button', { name: 'Add person' }).click();
	await expect(page.getByRole('heading', { name: `${first} ${last}` })).toBeVisible();
	const url = page.url();
	const gift = `Klavier ${runLetters()}`;
	await sortOnHome(page, `${first} wünscht sich ${gift}.`);

	await expect(page.getByTestId('proposal-moment')).toBeDisabled();
	await expect(page.getByTestId('proposal-moment')).not.toBeChecked();
	await expect(page.getByTestId('proposal-moment-row')).toContainText(
		'Mention someone to keep the moment.'
	);
	await expect(primary(page)).toHaveText(/^\s*Save 1 item/);
	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText('1 item saved');
	await expect(field(page)).toHaveValue('');
	await expectOnPage(page, url, [['[data-testid="gift-ideas"]', gift]]);
});

test.describe('by finger', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

	test('every value of a row and the person on it answer 44 px', async ({ page }) => {
		const recipient = await addOwnPerson(page);
		const giver = await addOwnPerson(page);
		const namesake = await addOwnPerson(page, giver.first);
		await page.goto('/?compose');
		await appReady(page);
		await field(page).fill(
			`${namesake.first} hat zu Weihnachten ${recipient.first} das Buch Momo geschenkt`
		);
		await sortButton(page).click();
		await expect(row(page, 'gift')).toBeVisible();
		expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);

		// The person, the title, the open giver and the occasion.
		const targets = row(page, 'gift').locator(
			'[data-value], [data-proposal-person], [data-proposal-giver]'
		);
		await expect(targets).toHaveCount(4);
		for (const target of await targets.all()) {
			const box = await target.boundingBox();
			expect(box?.height).toBeGreaterThanOrEqual(44);
			expect(box?.width).toBeGreaterThanOrEqual(44);
		}
	});
});

test.describe('by keyboard, in the sheet', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('a value is opened, kept and restored, a row left out and a question closed without leaving the sheet', async ({
		page
	}) => {
		const { first } = await addOwnPerson(page);
		await page.goto('/?compose');
		await appReady(page);
		await field(page).fill(severalAbout(first));
		await sortButton(page).press('Enter');
		const title = titleOf(row(page, 'gift'));
		await expect(title).toBeVisible();

		await title.press('Enter');
		const input = row(page, 'gift').getByRole('textbox', { name: 'Title' });
		await expect(input).toBeFocused();
		await input.press('ControlOrMeta+a');
		await page.keyboard.type('Schal');
		await page.keyboard.press('Enter');
		await expect(title).toHaveText('Schal');
		await expect(title).toBeFocused();

		await page.keyboard.press('Enter');
		await page.keyboard.type(' rot');
		await page.keyboard.press('Escape');
		await expect(title).toHaveText('Schal');
		await expect(title).toBeFocused();
		await expect(page.getByTestId('compose-sheet')).toBeVisible();

		await keep(page, 'Schal').press('Space');
		await expect(keep(page, 'Schal')).not.toBeChecked();
		await expect(primary(page)).toHaveText(/^\s*Save 3 items/);

		const who = row(page, 'gift').locator('[data-proposal-person]');
		await who.press('Enter');
		await expect(who).toHaveAttribute('aria-expanded', 'true');
		await page.keyboard.press('Escape');
		await expect(who).toHaveAttribute('aria-expanded', 'false');
		await expect(who).toBeFocused();
		await expect(page.getByTestId('compose-sheet')).toBeVisible();
		await expectFitsWidth(page);
	});
});

test('a private moment files its suggestions privately, and the other member sees only the shared one', async ({
	page,
	browser
}) => {
	const { first, url } = await addOwnPerson(page);
	const shared = `Handschuhe ${runLetters()}`;
	const secret = `Uhr ${runLetters()}`;

	await sortOnHome(page, `${first} wünscht sich ${shared}.`);
	await saveAll(page);
	await sortOnHome(page, `${first} wünscht sich ${secret}.`);
	// The switch's input is visually hidden; its pill takes the click, as a finger's would.
	await composer(page).getByText('Shared', { exact: true }).click();
	await expect(
		composer(page).getByRole('switch', { name: 'Share with household' })
	).not.toBeChecked();
	await saveAll(page);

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

/** Nina, who says she is `person`, so a gift for them is a surprise to keep from her. */
async function asNinaBeing(
	browser: Browser,
	person: string,
	run: (nina: Page) => Promise<void>
): Promise<void> {
	const nina = await signInAsNina(browser);
	try {
		await sayIAm(nina, person);
		await run(nina);
	} finally {
		await releaseSelfClaim(nina);
		await nina.context().close();
	}
}

const moment = (page: Page) => page.getByTestId('proposal-moment');
const momentLine = (page: Page) => page.getByTestId('proposal-moment-row');
const couldRead = (first: string) => `${first} could read it and learn of the surprise.`;
const PHOTOS_WAIT = 'Tick Keep the moment, or remove the photos.';

/** The moments on the person's journal that hold `text`. */
async function momentsWith(page: Page, url: string, text: string): Promise<Locator> {
	await page.goto(`${new URL(url).pathname}/journal`);
	await appReady(page);
	await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible();
	return page.locator('article', { hasText: text });
}

test('a gift for a member on a coming day says it is a surprise, is hidden from them and keeps no moment', async ({
	page,
	browser
}) => {
	const recipient = await addOwnPerson(page);
	const giver = await addOwnPerson(page);
	const control = `Handschuhe ${runLetters()}`;
	const title = `Momo ${runLetters()}`;
	// An idea with no giver is no surprise: it is what Nina does see, beside the one moment it keeps.
	await sortOnHome(page, `${recipient.first} wünscht sich ${control}.`);
	await saveAll(page);

	await asNinaBeing(browser, `${recipient.first} ${recipient.last}`, async (nina) => {
		await sortOnHome(
			page,
			`${giver.first} ${giver.last} hat zu Weihnachten ${recipient.first} das Buch ${title} geschenkt`
		);
		const gift = row(page, 'gift');
		const surprise = gift.getByText(`A surprise: hidden from ${recipient.first}.`);
		// Last Christmas is over: nothing to keep from anybody, until the coming one is chosen.
		await expect(dayOf(gift)).toContainText(/24 December 2049/);
		await expect(surprise).toHaveCount(0);
		await expect(moment(page)).toBeChecked();
		await gift.getByRole('group', { name: 'Year' }).getByRole('button', { name: '2050' }).click();
		await expect(surprise).toBeVisible();
		await expect(moment(page)).not.toBeChecked();
		await expect(momentLine(page)).toContainText(couldRead(recipient.first));
		await expect(primary(page)).toHaveText(/^\s*Save 1 item/);
		await primary(page).click();
		await expect(saved(page).getByRole('heading')).toHaveText('1 item saved');

		const given = await givenTab(page, recipient.url, title);
		await expect(given).toContainText(`hidden from ${recipient.first}`);
		await expect(await momentsWith(page, recipient.url, control)).toHaveCount(1);
		await expect(page.locator('article', { hasText: title })).toHaveCount(0);

		await nina.goto(recipient.url);
		await appReady(nina);
		await expect(giftIdea(nina, control)).toHaveCount(1);
		await expect(nina.getByRole('main')).not.toContainText(title);
	});
});

test('beside a surprise a photo holds Save until the moment is ticked or the photo removed', async ({
	page,
	browser
}) => {
	const recipient = await addOwnPerson(page);
	const giver = await addOwnPerson(page);
	const title = `Momo ${runLetters()}`;

	await asNinaBeing(browser, `${recipient.first} ${recipient.last}`, async () => {
		await page.goto('/');
		await appReady(page);
		await field(page).fill(
			`${giver.first} ${giver.last} hat zu Weihnachten ${recipient.first} das Buch ${title} geschenkt`
		);
		await addDevicePhoto(page);
		await sortButton(page).click();
		await row(page, 'gift')
			.getByRole('group', { name: 'Year' })
			.getByRole('button', { name: '2050' })
			.click();

		const hint = page.getByTestId('photos-unkept');
		await expect(moment(page)).not.toBeChecked();
		await expect(moment(page)).toBeEnabled();
		await expect(momentLine(page)).toContainText(couldRead(recipient.first));
		await expect(hint).toHaveText(PHOTOS_WAIT);
		await expect(primary(page)).toBeDisabled();

		await moment(page).check();
		await expect(hint).toHaveCount(0);
		await expect(primary(page)).toBeEnabled();
		await moment(page).uncheck();
		await expect(primary(page)).toBeDisabled();

		await composer(page).getByRole('button', { name: 'Remove photos' }).click();
		await expect(page.getByTestId('photo-count')).toHaveCount(0);
		await expect(field(page)).toBeFocused();
		await expect(hint).toHaveCount(0);
		await expect(primary(page)).toHaveText(/^\s*Save 1 item/);
		await primary(page).click();
		await expect(saved(page).getByRole('heading')).toHaveText('1 item saved');

		await givenTab(page, recipient.url, title);
		await expect(await momentsWith(page, recipient.url, title)).toHaveCount(0);
	});
});

test('a text about a gift hidden from a member keeps no moment, also once the gift is bought', async ({
	page,
	browser
}) => {
	const recipient = await addOwnPerson(page);
	const name = `${recipient.first} ${recipient.last}`;
	const title = `Teleskop ${runLetters()}`;
	const text = `Das ${title} für ${recipient.first} ist gekauft`;

	await asNinaBeing(browser, name, async (nina) => {
		await page.goto(recipient.url);
		await appReady(page);
		const card = page.locator('#section-gifts');
		const form = card.getByTestId('gift-form');
		// What Nina does see: a shared idea beside the hidden one.
		const control = `Handschuhe ${runLetters()}`;
		await card.getByRole('button', { name: 'Idea', exact: true }).click();
		await form.getByLabel('What?').fill(control);
		await form.getByRole('button', { name: 'Save' }).click();
		await expect(giftIdea(page, control)).toBeVisible();
		await card.getByRole('button', { name: 'Idea', exact: true }).click();
		await form.getByLabel('What?').fill(title);
		await form.getByText(`Everyone but ${name}`, { exact: true }).click();
		await form.getByRole('button', { name: 'Save' }).click();
		await expect(giftIdea(page, title).getByTestId('gift-surprise')).toBeVisible();

		const sortWithPhoto = async () => {
			await page.goto('/');
			await appReady(page);
			await field(page).fill(text);
			await addDevicePhoto(page);
			await sortButton(page).click();
			await expect(momentLine(page)).toContainText(couldRead(recipient.first));
			await expect(moment(page)).not.toBeChecked();
			await expect(moment(page)).toBeEnabled();
			await expect(page.getByTestId('photos-unkept')).toHaveText(PHOTOS_WAIT);
			await expect(primary(page)).toBeDisabled();
		};

		await sortWithPhoto();
		await expect(row(page, 'gift')).toContainText('Mark a gift as bought');
		await composer(page).getByRole('button', { name: 'Remove photos' }).click();
		await expect(primary(page)).toHaveText(/^\s*Save 1 item/);
		await primary(page).click();
		await expect(saved(page).getByRole('heading')).toHaveText('1 item saved');
		await expect(await momentsWith(page, recipient.url, title)).toHaveCount(0);
		await page.goto(recipient.url);
		await expect(page.getByTestId('gift-ready').locator('li', { hasText: title })).toHaveCount(1);

		await sortWithPhoto();

		await nina.goto(recipient.url);
		await appReady(nina);
		await expect(giftIdea(nina, control)).toHaveCount(1);
		await expect(nina.getByRole('main')).not.toContainText(title);
	});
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
const SLOW_HINT = /This is taking longer than usual\. Stella gives up after 60 seconds\./;
/** The status line's slow hint shows from five seconds on (`SLOW_HINT_AFTER_MS`). */
const SLOW_AFTER_MS = 5000;

test('while Sort it out waits, the button is busy, the status line says so and later that a local model is slow, and a second tap sends nothing', async ({
	page
}) => {
	await page.clock.install();
	const sorting = await holdSorting(page);
	await page.goto('/');
	await appReady(page);
	await field(page).fill('Sandra wünscht sich ein Klavier.');
	await sortButton(page).click();

	await expect(sortButton(page)).toHaveText(/Continue/);
	await expect(sortButton(page)).toHaveAttribute('aria-busy', 'true');
	await expect(sortStatus(page)).toHaveText(/Stella is reading your text\./);
	await sorting.routed;
	// The text stays the member's while it reads.
	await expect(field(page)).toBeEditable();

	await expect(sortButton(page)).toBeDisabled();
	// A finger still lands on a button marked disabled only for assistive tech.
	await sortButton(page).click({ force: true });
	await page.clock.runFor(SLOW_AFTER_MS);
	await expect(sortStatus(page)).toHaveText(SLOW_HINT);

	sorting.release();
	await expect(keep(page, 'ein Klavier')).toBeChecked();
	await expect(sortStatus(page)).toHaveCount(0);
	await expect(primary(page)).toHaveText(/Save \d+ item/);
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
	await sortStatus(page).getByRole('button', { name: 'Stop waiting for the assistant' }).click();
	await aborted;

	await expect(sortStatus(page)).toHaveCount(0);
	await expect(sortButton(page)).toHaveText(/Continue/);
	await expect(sortButton(page)).toBeEnabled();
	await expect(page.getByTestId('sort-failed')).toHaveCount(0);
	await expect(proposals(page)).toHaveCount(0);
	await expect(field(page)).toHaveValue(text);
	sorting.release();
});

test('a model too slow for the timeout says so, Try again asks again, and Save as a moment saves it', async ({
	page
}) => {
	const { first, url } = await addOwnPerson(page);
	await page.goto('/');
	await appReady(page);
	await mention(page, first, new RegExp(`^${first} Sorter`));
	const words = `hat Geburtstag ${runLetters()}`;
	await field(page).pressSequentially(` ${words} ${DEMO_TOO_SLOW_CUE}`);
	await sortButton(page).click();

	const failed = page.getByTestId('sort-failed');
	await expect(failed.getByRole('alert')).toHaveText('The assistant took too long to answer.');
	const askedAgain = page.waitForRequest((request) => request.url().endsWith('?/sortItOut'));
	await failed.getByRole('button', { name: 'Try again' }).click();
	await askedAgain;
	await expect(failed.getByRole('alert')).toHaveText('The assistant took too long to answer.');

	await failed.getByRole('button', { name: 'Save as a moment' }).click();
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
		// The way back quotes the text.
		await expect(sheet.getByText('Sandra wünscht sich ein Klavier')).toBeVisible();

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

		await expect(sheet.getByTestId('sort-it-out')).toHaveText(/Continue/);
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
		await expect(fieldOf(given.first(), 'occasion')).toContainText('Birthday');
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
			await expect(title).toHaveText(/Die unendliche Geschichte/);
			expect(await readsInFull(title)).toBe(true);
			await proposals(page).getByRole('button', { name: 'Pick another date' }).click();
			await proposals(page).locator('[data-proposal-giver]').click();
			await expect(proposals(page).getByRole('button', { name: 'None of these' })).toBeVisible();
			await fieldOf(row(page, 'gift'), 'occasion').locator('[data-value]').click();
			await title.click();

			await expectFitsWidth(page);
			await proposals(page).screenshot({
				path: testInfo.outputPath(`proposals-${viewport.width}.png`)
			});
		});

		test('a change not possible yet, beside a suggestion, fits the width', async ({ page }) => {
			const { first, last } = await addOwnPerson(page);
			await page.goto('/?compose');
			await appReady(page);
			await field(page).fill(
				`${first} hat mir einen Kaktus geschenkt. ${first} wünscht sich ein Klavier.`
			);
			await sortButton(page).click();
			await expect(notYet(page)).toHaveText(`Not possible here yet: gift from ${first} ${last}`);
			await expect(proposals(page).locator('[data-proposal]')).toHaveCount(1);
			await expectFitsWidth(page);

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
			await expect(title).toHaveText(gift);
			expect(await readsInFull(title)).toBe(true);
			await expectFitsWidth(page);

			await title.click();
			const input = row(page, 'gift').getByRole('textbox', { name: 'Title' });
			// The phone keyboard offers no line-break key.
			await expect(input).toHaveAttribute('enterkeyhint', 'done');
			// Typed or pasted longer, it grows along; a pasted line break becomes a space.
			await input.fill(`${gift}\nund ${gift}`);
			await expect(input).toHaveValue(`${gift} und ${gift}`);
			expect(await readsInFull(input)).toBe(true);
			await expectFitsWidth(page);
			// The submit event fires within the key press, so no waiting is needed to count it.
			await page.evaluate(() => {
				document.addEventListener('submit', () => (document.body.dataset.submitted = 'yes'), true);
			});
			await input.press('Enter');
			await expect(input).toHaveCount(0);
			await expect(page.locator('body')).not.toHaveAttribute('data-submitted');
			await expect(title).toHaveText(`${gift} und ${gift}`);
			expect(await readsInFull(title)).toBe(true);
			await proposals(page).screenshot({
				path: testInfo.outputPath(`long-title-${viewport.width}.png`)
			});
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
				'Stella can read at most 4,000 characters. Shorten the text.'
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
			await expect(fieldOf(row(page, 'gift'), 'from')).toContainText('You wrote');
			await expect(fieldOf(row(page, 'gift'), 'from')).toContainText(`Knows ${friend.first}`);
			await chip.click();
			await proposals(page).getByRole('button', { name: 'Find someone else' }).click();

			await expectFitsWidth(page);
			await proposals(page).screenshot({
				path: testInfo.outputPath(`corrected-${viewport.width}.png`)
			});
		});
	});
}

const TABLET = { width: 1194, height: 834 };

test('Undo everything takes back the rows and the moment, and the text is still there', async ({
	page
}) => {
	await page.setViewportSize(TABLET);
	const { first, url } = await addOwnPerson(page);
	const gift = `Drachen ${runLetters()}`;
	const todo = `Schnur kaufen ${runLetters()}`;
	const text = `${first} wünscht sich ${gift}. Erinnern: ${todo}.`;
	await sortOnHome(page, text);
	await expect(primary(page)).toHaveText(/^\s*Save 3 items/);
	await saveAll(page);
	await expect(saved(page).getByRole('listitem')).toHaveCount(3);
	await expectFitsWidth(page);

	await saved(page).getByRole('button', { name: 'Undo everything' }).click();
	await expect(saved(page).getByRole('heading')).toHaveText('Everything undone');
	await expect(field(page)).toHaveValue(text);
	await expect(page.getByTestId('toasts').getByText('Moment removed')).toBeVisible();
	await expectFitsWidth(page);
	await saved(page).getByRole('button', { name: 'Edit the suggestion' }).click();
	await expect(keep(page, gift)).toBeChecked();
	await expect(saved(page)).toHaveCount(0);

	await expect(async () => {
		await page.goto(url);
		await appReady(page);
		await expect(page.locator('#section-story')).not.toContainText(gift, { timeout: 1000 });
		await expect(page.locator('#section-gifts')).not.toContainText(gift, { timeout: 1000 });
		await expect(page.locator('#section-todos')).not.toContainText(todo, { timeout: 1000 });
	}).toPass();
});

for (const { from, to } of [
	{ from: TABLET, to: PIXEL_9_PRO },
	{ from: PIXEL_9_PRO, to: TABLET }
]) {
	test(`an undo still running keeps its list from ${from.width} to ${to.width} px`, async ({
		page
	}, testInfo) => {
		await page.setViewportSize(from);
		const { first } = await addOwnPerson(page);
		const text = `${first} wünscht sich Drachen ${runLetters()}.`;
		await sortOnHome(page, text, from === TABLET ? '/' : '/?compose');
		await saveAll(page);
		let release = () => {};
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route(
			(url) => url.search === '?/undoChangeSet',
			async (route) => {
				await held;
				await route.continue();
			}
		);
		const undo = saved(page).getByRole('button', { name: 'Undo everything' });
		await undo.click();
		await expect(undo).toBeDisabled();

		await page.setViewportSize(to);
		await expect(undo).toBeDisabled();
		await expectFitsWidth(page);
		await page.screenshot({ path: testInfo.outputPath(`undoing-${to.width}.png`) });
		release();

		await expect(saved(page).getByRole('heading')).toHaveText('Everything undone');
		await expect(field(page)).toHaveValue(text);
		await expect(page.getByTestId('toasts').getByText('Moment removed')).toBeVisible();
		await expectFitsWidth(page);
	});
}

const PIXEL = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
	'base64'
);

const addPhotos = (page: Page) => composer(page).getByRole('button', { name: 'Add photos' });

async function addDevicePhoto(page: Page): Promise<void> {
	await addPhotos(page).click();
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('menuitem', { name: 'From this device' }).click();
	const picker = await chooser;
	await picker.setFiles({ name: 'kite.png', mimeType: 'image/png', buffer: PIXEL });
	await expect(page.getByTestId('photo-count')).toHaveText('1');
	// Emptied, so the same file picked again after *Remove photos* still fires.
	await expect.poll(() => picker.element().inputValue()).toBe('');
}

/** One photo from this device and one Immich keeps, onto the moment being written. */
async function addBothPhotos(page: Page): Promise<void> {
	await addDevicePhoto(page);
	await addPhotos(page).click();
	await page.getByRole('menuitem', { name: 'From Immich' }).click();
	const sheet = page.getByTestId('immich-library').filter({ visible: true });
	await sheet.getByRole('button', { name: 'An earlier day with photos' }).click();
	await sheet.getByTestId('immich-library-photos').getByRole('button').first().click();
	await sheet.getByRole('button', { name: 'Add 1 photo', exact: true }).click();
	await expect(page.getByTestId('photo-count')).toHaveText('2');
}

test('Undo everything takes a moment with a device photo and an Immich photo back', async ({
	page
}) => {
	const { first, url } = await addOwnPerson(page);
	const gift = `Drachen ${runLetters()}`;
	await page.goto('/');
	await appReady(page);
	await field(page).fill(`${first} wünscht sich ${gift}.`);
	await addBothPhotos(page);
	await sortButton(page).click();
	await saveAll(page);
	// Both photos are on the entry before it is taken back.
	const entry = page.locator('article', { hasText: gift });
	await expect(async () => {
		const journal = await page.context().newPage();
		await journal.goto(`${new URL(url).pathname}/journal`);
		const photos = journal.locator('article', { hasText: gift }).locator('img[src^="/media/"]');
		await expect(photos).toHaveCount(2, { timeout: 1000 });
		await journal.close();
	}).toPass();

	await saved(page).getByRole('button', { name: 'Undo everything' }).click();
	await expect(saved(page).getByRole('heading')).toHaveText('Everything undone');
	await expect(page.getByTestId('toasts').getByText('Moment removed')).toBeVisible();
	await page.goto(`${new URL(url).pathname}/journal`);
	await appReady(page);
	await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible();
	await expect(entry).toHaveCount(0);
});

test('saving again right after an undo keeps the new save', async ({ page }) => {
	const { first, url } = await addOwnPerson(page);
	const gift = `Drachen ${runLetters()}`;
	await sortOnHome(page, `${first} wünscht sich ${gift}.`);
	await saveAll(page);
	await saved(page).getByRole('button', { name: 'Undo everything' }).click();
	await saved(page).getByRole('button', { name: 'Edit the suggestion' }).click();
	await saveAll(page);

	await expectOnPage(page, url, [
		['#section-story', gift],
		['#section-gifts', gift]
	]);
});

test('Undo everything keeps a journal entry the day already held, and says so', async ({
	page
}) => {
	const { first, url } = await addOwnPerson(page);
	const earlier = `Drachen ${runLetters()}`;
	const later = `Kreide ${runLetters()}`;
	await sortOnHome(page, `${first} wünscht sich ${earlier}.`);
	await saveAll(page);
	await sortOnHome(page, `${first} wünscht sich ${later}.`);
	await saveAll(page);

	await saved(page).getByRole('button', { name: 'Undo everything' }).click();
	await expect(saved(page)).toContainText(MOMENT_STAYS);
	await expect(saved(page).getByRole('link', { name: 'Open the journal' })).toBeVisible();
	await expectOnPage(page, url, [
		['#section-story', earlier],
		['#section-story', later],
		['#section-gifts', earlier]
	]);
	await expect(page.locator('#section-gifts')).not.toContainText(later);
});

test('Undo everything keeps a moment somebody added to meanwhile', async ({ page, context }) => {
	const { first, url } = await addOwnPerson(page);
	const gift = `Drachen ${runLetters()}`;
	const added = `Nachtrag ${runLetters()}`;
	await sortOnHome(page, `${first} wünscht sich ${gift}.`);
	await saveAll(page);

	const elsewhere = await context.newPage();
	await elsewhere.goto(`${new URL(url).pathname}/journal`);
	await appReady(elsewhere);
	await elsewhere.getByRole('button', { name: 'Write a moment' }).click();
	await elsewhere.getByRole('textbox', { name: 'Moment', exact: true }).fill(added);
	await elsewhere.getByRole('button', { name: 'Save moment' }).click();
	await expect(elsewhere.getByText(added)).toBeVisible();
	await elsewhere.close();

	await saved(page).getByRole('button', { name: 'Undo everything' }).click();
	await expect(saved(page)).toContainText(MOMENT_STAYS);
	await expectOnPage(page, url, [
		['#section-story', added],
		['#section-story', gift]
	]);
});

test('Edit the suggestion still works after following a link and coming back', async ({ page }) => {
	const { first } = await addOwnPerson(page);
	const gift = `Drachen ${runLetters()}`;
	await sortOnHome(page, `${first} wünscht sich ${gift}.`);
	await saveAll(page);
	await saved(page).getByRole('button', { name: 'Undo everything' }).click();
	await expect(saved(page).getByRole('heading')).toHaveText('Everything undone');
	await page.getByRole('link', { name: 'People', exact: true }).first().click();
	await expect(page).toHaveURL(/\/contacts/);
	await page.goBack();
	await saved(page).getByRole('button', { name: 'Edit the suggestion' }).click();
	await expect(keep(page, gift)).toBeChecked();
});

/** What the service worker tells the page; this project runs without one, so the case says it. */
const reportReach = (page: Page, reachable: boolean) =>
	page.evaluate(
		(data) => {
			navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data }));
		},
		{ type: REPORT_REACHABILITY, reachable }
	);

test('out of reach, Save is off while a row is ticked', async ({ page }) => {
	const { first } = await addOwnPerson(page);
	await sortOnHome(page, `${first} wünscht sich Drachen ${runLetters()}.`);
	const save = page.getByTestId('composer-save');
	await expect(save).toBeEnabled();
	await reportReach(page, false);
	await expect(save).toBeDisabled();
	await expect(save).toContainText('Needs a connection');
	await reportReach(page, true);
	await expect(save).toBeEnabled();
});

test('a birthday changed meanwhile is not overwritten: nothing is written and both are shown', async ({
	page,
	context
}) => {
	await page.setViewportSize(TABLET);
	const { first, url } = await addOwnPerson(page);
	await sortOnHome(page, `${first} hat am 17. Oktober Geburtstag.`);
	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText('1 item saved');

	await sortOnHome(page, `${first} hat am 3. Mai Geburtstag.`);
	const birthday = row(page, 'birthday');
	await expect(birthday.getByTestId('proposal-previous')).toContainText('17 October');

	const meanwhile = await context.newPage();
	await sortOnHome(meanwhile, `${first} hat am 5. Juni Geburtstag.`);
	await primary(meanwhile).click();
	await expect(saved(meanwhile).getByRole('heading')).toHaveText('1 item saved');
	await meanwhile.close();

	await primary(page).click();
	await expect(birthday.getByRole('checkbox')).not.toBeChecked();
	await expect(birthday.getByTestId('proposal-previous')).toContainText('5 June');
	await expect(birthday).toContainText('3 May');
	await expect(proposals(page)).toContainText('Changed meanwhile, so nothing was saved.');
	await expect(saved(page)).toHaveCount(0);
	await expect(field(page)).toHaveValue(`${first} hat am 3. Mai Geburtstag.`);
	await expectFitsWidth(page);
	await expectOnPage(page, url, [['main', '5 June']]);
});

for (const viewport of [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 }
]) {
	test.describe(`the saved list at ${viewport.width} px`, () => {
		test.use({ viewport, hasTouch: true });

		test('stays in the sheet, fits the width, and undoes', async ({ page }) => {
			const { first } = await addOwnPerson(page);
			const text = `${first} wünscht sich Buntstifte ${runLetters()}.`;
			await page.goto('/?compose');
			await appReady(page);
			await field(page).fill(text);
			await sortButton(page).click();
			await saveAll(page);
			await expectFitsWidth(page);
			// Short enough that the sheet is taller than the screen.
			await page.setViewportSize({ width: viewport.width, height: 360 });
			await expectReachable(saved(page).getByRole('button', { name: 'Undo everything' }));
			await expectReachable(sortButton(page));

			await saved(page).getByRole('button', { name: 'Undo everything' }).click();
			await expect(saved(page).getByRole('heading')).toHaveText('Everything undone');
			await expect(field(page)).toHaveValue(text);
			await expectFitsWidth(page);
		});
	});
}

test('more than 30 ticked rows cannot be saved, and the bar says how many', async ({ page }) => {
	const { first } = await addOwnPerson(page);
	const books = Array.from({ length: 31 }, (_, at) => `Band ${at + 1} (1)`);
	await page.goto('/');
	await appReady(page);
	await field(page).fill('Folgende Bücher schenken wir heute ');
	await mention(page, first, new RegExp(`^${first} Sorter`));
	await page.keyboard.insertText(`\n${books.join('\n')}`);
	await sortButton(page).click();

	await expect(page.getByTestId('too-many-rows')).toHaveText(
		'31 rows ticked; Stella saves at most 30 at once.'
	);
	await expect(primary(page)).toBeDisabled();
	await keep(page, 'Band 31').uncheck();
	await expect(page.getByTestId('too-many-rows')).toHaveCount(0);
	await expect(primary(page)).toBeEnabled();
});

// Changes to the person (docs/dev/02 §2.28.11).

const contactRow = (page: Page) => page.locator('section[data-row="Contact"]');
const addressFact = (page: Page) =>
	page.getByTestId('identity-facts').locator('[data-fact="address"]');
/** On a phone the composer is a sheet, which these cases stay in from the first step. */
const SHEET = '/?compose';
/** Sorts a text and saves the rows it ticks, the moment left out. */
async function saveRowsOf(page: Page, text: string, at = '/'): Promise<void> {
	await sortOnHome(page, text, at);
	const moment = proposals(page).getByTestId('proposal-moment');
	if (await moment.isChecked()) await moment.uncheck();
	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText('1 item saved');
}

test('a new last name keeps the old one as former name, by which they are still found', async ({
	page
}, testInfo) => {
	const { first, last, url } = await addOwnPerson(page);
	const newLast = `Neuer${runLetters()}`;
	await page.setViewportSize(PIXEL_9_PRO);
	await sortOnHome(page, `${first} ${last} heisst jetzt ${first} ${newLast}.`, SHEET);

	const name = row(page, 'name');
	await expect(name).toContainText('Change the name');
	await expect(fieldOf(name, 'lastName')).toContainText(last);
	await expect(fieldOf(name, 'lastName').locator('[data-value]')).toHaveText(newLast);
	await expect(fieldOf(name, 'formerName').locator('[data-value]')).toHaveText(last);
	await expect(fieldOf(name, 'shownAs')).toContainText(`${first} ${newLast}`);
	await expect(name).toContainText(`${first} can still be found as “${last}”.`);
	await expect(proposals(page).getByTestId('proposal-moment')).not.toBeChecked();
	await expect(proposals(page)).toContainText('A correction only, so this is not ticked.');
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expect(name).toBeVisible();
		await expectFitsWidth(page);
		if (width === 412)
			await proposals(page).screenshot({ path: testInfo.outputPath(`rename-${scheme}.png`) });
	});

	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText('1 item saved');
	await expect(saved(page).getByRole('listitem')).toContainText(`${first} ${newLast}`);
	await page.goto(url);
	await expect(page.getByRole('heading', { level: 1 })).toContainText(`${first} ${newLast}`);
	await page.goto('/contacts');
	await appReady(page);
	await page.getByRole('searchbox', { name: 'Find someone' }).fill(last);
	await expect(page.getByRole('link', { name: new RegExp(`${first} ${newLast}`) })).toBeVisible();
});

test('a new phone number stands on the identity card, and undo takes it off again', async ({
	page
}) => {
	const { first, url } = await addOwnPerson(page);
	await sortOnHome(page, `${first} hat eine neue Nummer: 044 555 12 34.`);
	const phone = row(page, 'phone');
	await expect(phone).toContainText('Add a phone number');
	await expect(phone.getByTestId('proposal-previous')).toHaveCount(0);
	await saveAll(page);

	const other = await page.context().newPage();
	await expectOnPage(other, url, [['section[data-row="Contact"]', '044 555 12 34']]);
	await saved(page).getByRole('button', { name: 'Undo everything' }).click();
	await expect(saved(page).getByRole('heading')).toHaveText('Everything undone');
	await other.goto(url);
	await expect(other.getByRole('heading', { level: 1 })).toContainText(first);
	await expect(other.locator('main')).not.toContainText('044 555 12 34');
});

test('with two numbers on record the row asks which, and a further one is chosen first', async ({
	page
}) => {
	const { first, url } = await addOwnPerson(page);
	await saveRowsOf(page, `${first} hat eine neue Nummer: 044 555 77 00.`);
	await sortOnHome(page, `${first} hat eine neue Nummer: 079 555 00 11.`);
	const phone = row(page, 'phone');
	await expect(phone).toContainText('Change a phone number');
	await phone.locator('[data-field="phone"] [data-value]').click();
	await phone.getByRole('textbox', { name: 'Phone' }).fill('044 555 77 00');
	await expect(phone).toContainText('Already on record');
	await expect(phone.getByRole('checkbox')).toBeDisabled();
	await phone.getByRole('textbox', { name: 'Phone' }).press('Escape');
	await expect(phone.getByRole('checkbox')).toBeChecked();
	await page.goto(url);
	await appReady(page);
	const contact = contactRow(page);
	const toggle = contact.getByRole('button', { name: /^Contact/ });
	if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
	await contact.getByRole('button', { name: 'Add' }).click();
	await contact.getByPlaceholder('Value').fill('079 555 00 11');
	await contact.getByRole('button', { name: 'Add', exact: true }).last().click();
	await expect(contact).toContainText('079 555 00 11');

	await sortOnHome(page, `${first} hat eine neue Nummer: 044 555 12 34.`);
	await expect(phone).toContainText('Add a phone number');
	const which = fieldOf(phone, 'which');
	await expect(which.locator('[data-value]')).toHaveText('Add as a further one');
	await which.locator('[data-value]').click();
	await expect(which.getByRole('group').getByRole('button')).toHaveText([
		'044 555 77 00',
		'079 555 00 11',
		'Add as a further one'
	]);
	await which.getByRole('button', { name: '044 555 77 00' }).click();
	await expect(phone).toContainText('Change a phone number');
	await saveAll(page);
	await expectOnPage(page, url, [
		['section[data-row="Contact"]', '044 555 12 34'],
		['section[data-row="Contact"]', '079 555 00 11']
	]);
	await expect(contactRow(page)).not.toContainText('044 555 77 00');
});

test('a number changed meanwhile is not overwritten: nothing is written, the row shows both and is unticked', async ({
	page,
	context
}, testInfo) => {
	const { first, url } = await addOwnPerson(page);
	await page.setViewportSize(PIXEL_9_PRO);
	await saveRowsOf(page, `${first} hat eine neue Nummer: 044 555 77 00.`, SHEET);
	await sortOnHome(page, `${first} hat eine neue Nummer: 044 555 12 34.`, SHEET);
	const phone = row(page, 'phone');
	await expect(phone.getByTestId('proposal-previous')).toContainText('044 555 77 00');

	const meanwhile = await context.newPage();
	await saveRowsOf(meanwhile, `${first} hat eine neue Nummer: 079 555 00 11.`);
	await meanwhile.close();

	await primary(page).click();
	await expect(phone.getByRole('checkbox')).not.toBeChecked();
	await expect(phone.getByTestId('proposal-previous')).toContainText('079 555 00 11');
	await expect(phone.locator('[data-field="phone"] [data-value]')).toHaveText('044 555 12 34');
	await expect(proposals(page)).toContainText('Changed meanwhile, so nothing was saved.');
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expectFitsWidth(page);
		if (width === 412)
			await proposals(page).screenshot({ path: testInfo.outputPath(`stale-${scheme}.png`) });
	});
	await expectOnPage(page, url, [['section[data-row="Contact"]', '079 555 00 11']]);

	await sortOnHome(page, `${first} hat die Nummer 079 555 00 11 nicht mehr.`, SHEET);
	const removal = row(page, 'phone');
	await expect(removal).toContainText('Remove a phone number');
	await expect(removal).toContainText('removed');
	await expect(removal.getByRole('checkbox')).not.toBeChecked();
	await removal.getByRole('checkbox').check();
	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText('1 item saved');
	await page.goto(url);
	await expect(page.getByRole('heading', { level: 1 })).toContainText(first);
	await expect(page.locator('main')).not.toContainText('079 555 00 11');
});

test('an address changed for one of two people in a home moves them out and leaves the other', async ({
	page
}, testInfo) => {
	const [mover, stayer] = ['Fridolin Umzug', 'Sidonie Umzug'] as const;
	await seedHousehold(
		page,
		[mover, stayer],
		[{ from: mover, to: stayer, type: LINK.siblingOf }],
		{},
		[],
		[],
		[],
		{},
		{},
		{ [mover]: 'Lindenweg 4, 3000 Bern' }
	);
	const open = async (name: string) => {
		await page.goto(`/contacts/${personIdOf(name)}`);
		await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
		await appReady(page);
	};
	await open(mover);
	const editor = await factEditor(page, 'address');
	await editor.getByRole('button', { name: 'Also lives here …' }).click();
	const form = editor.getByTestId('share-home');
	await pickPerson(form.getByRole('combobox'), stayer);
	await form.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(addressFact(page).locator('[data-lives-with]')).toContainText(stayer);

	await page.setViewportSize(PIXEL_9_PRO);
	await sortOnHome(page, 'Fridolin wohnt jetzt an der Rosenstrasse 4, 3000 Bern.', SHEET);
	const address = row(page, 'address');
	await expect(address.getByTestId('proposal-previous')).toContainText('Lindenweg 4, 3000 Bern');
	const scope = fieldOf(address, 'scope');
	await expect(scope.locator('[data-value]')).toHaveText('Only Fridolin');
	await expect(address).toContainText(`${stayer} lives there too and stays`);
	await scope.locator('[data-value]').click();
	await scope.getByRole('button', { name: 'Everyone living there' }).click();
	await expect(address).toContainText(`Also changes for ${stayer}.`);
	await scope.locator('[data-value]').click();
	await scope.getByRole('button', { name: 'Only Fridolin' }).click();
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expectFitsWidth(page);
		if (width === 412)
			await proposals(page).screenshot({ path: testInfo.outputPath(`address-${scheme}.png`) });
	});
	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText('1 item saved');

	await open(mover);
	await expect(addressFact(page)).toContainText('Rosenstrasse 4, 3000 Bern');
	await expect(addressFact(page)).not.toContainText('Lindenweg');
	await open(stayer);
	await expect(addressFact(page)).toContainText('Lindenweg 4, 3000 Bern');
	await expect(addressFact(page).locator('[data-lives-with]')).toHaveCount(0);
});

test('a job is put on record, and a number taken off, and undo takes each back', async ({
	page
}) => {
	const { first, url } = await addOwnPerson(page);
	const undoAll = async () => {
		await saved(page).getByRole('button', { name: 'Undo everything' }).click();
		await expect(saved(page).getByRole('heading')).toHaveText('Everything undone');
	};
	const other = await page.context().newPage();
	const job = other.locator('[data-fact="job"]');

	await saveRowsOf(page, `${first} arbeitet jetzt bei der Post.`);
	await expect(saved(page).getByRole('listitem')).toContainText('Add a job');
	await other.goto(url);
	await expect(job).toContainText('Post');
	await undoAll();
	await other.goto(url);
	await expect(other.getByRole('heading', { level: 1 })).toContainText(first);
	await expect(job).toHaveCount(0);

	await saveRowsOf(page, `${first} hat eine neue Nummer: 044 555 77 00.`);
	await sortOnHome(page, `${first} hat die Nummer 044 555 77 00 nicht mehr.`);
	await row(page, 'phone').getByRole('checkbox').check();
	await primary(page).click();
	await expect(saved(page).getByRole('listitem')).toContainText('Remove a phone number');
	await other.goto(url);
	await expect(other.getByRole('heading', { level: 1 })).toContainText(first);
	await expect(other.locator('main')).not.toContainText('044 555 77 00');
	await undoAll();
	await expectOnPage(other, url, [['section[data-row="Contact"]', '044 555 77 00']]);
});

test('a death told in a text is recorded with its day', async ({ page }, testInfo) => {
	const { first, url } = await addOwnPerson(page);
	await page.setViewportSize(PIXEL_9_PRO);
	await sortOnHome(page, `${first} ist gestern gestorben.`, SHEET);
	const death = row(page, 'death');
	await expect(death).toContainText('Record a death');
	await expect(fieldOf(death, 'died')).toContainText('14 June 2050');
	await expect(death).toContainText('No birthday reminder and no age from now on');
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expectFitsWidth(page);
		if (width === 412)
			await proposals(page).screenshot({ path: testInfo.outputPath(`death-${scheme}.png`) });
	});
	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText('1 item saved');
	await page.goto(url);
	await expect(page.locator('[data-fact="died"]')).toContainText('14 June 2050');
});

test('a death told of somebody married says beside it that the marriage reads as widowed', async ({
	page
}, testInfo) => {
	const first = `Quill${runLetters()}`;
	const last = `Sorter${runLetters()}`;
	const spouse = `Wilma ${last}`;
	await seedHousehold(
		page,
		[`${first} ${last}`, spouse],
		[{ from: `${first} ${last}`, to: spouse, type: LINK.spouseOf }]
	);
	await page.setViewportSize(PIXEL_9_PRO);
	await sortOnHome(page, `${first} ist gestern gestorben.`, SHEET);
	const death = row(page, 'death');
	await expect(death).toContainText(
		`The marriage to ${spouse} ends with the death and reads as widowed.`
	);
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expectFitsWidth(page);
		if (width === 412)
			await proposals(page).screenshot({ path: testInfo.outputPath(`widows-${scheme}.png`) });
	});
	for (const viewport of [
		{ width: 360, height: 800 },
		{ width: 390, height: 844 },
		{ width: 1194, height: 834 }
	]) {
		await page.setViewportSize(viewport);
		await expectFitsWidth(page);
	}
});

for (const viewport of [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
]) {
	test(`the changes to a person fit at ${viewport.width} px, their editors open`, async ({
		page
	}) => {
		await page.setViewportSize(viewport);
		const { first, last } = await addOwnPerson(page);
		await page.goto('/?compose');
		await appReady(page);
		await field(page).fill(
			`${first} ${last} heisst jetzt ${first} Neuer. ${first} ist gestern gestorben. ${first} hat eine neue Nummer: 044 555 12 34.`
		);
		await sortButton(page).click();
		await expect(proposals(page).locator('[data-proposal]')).toHaveCount(3);
		await fieldOf(row(page, 'name'), 'lastName').locator('[data-value]').click();
		await fieldOf(row(page, 'phone'), 'contactKind').locator('[data-value]').click();
		await fieldOf(row(page, 'death'), 'died').locator('[data-value]').click();
		await expect(row(page, 'phone').getByRole('button', { name: 'Job or employer' })).toBeVisible();
		await expectFitsWidth(page);
		// A phone's sheet is taller than the screen here: its bar stays, and the last row scrolls up.
		if (viewport.width < 768) await expect(primary(page)).toBeInViewport({ ratio: 1 });
		await expectReachable(row(page, 'death').getByRole('checkbox'));
		if (viewport.width < 768) {
			// A phone on its side: too short for a bar that stays, so the whole sheet scrolls.
			await page.setViewportSize({ width: 667, height: 375 });
			await expectReachable(row(page, 'death').getByRole('checkbox'));
			await expectReachable(primary(page));
		}
	});
}

/** Elias and Theo as uncle and nephew, their names only this case's. */
async function seedUncle(page: Page) {
	const letters = runLetters();
	const elias = `Elias${letters} Zimmermann`;
	const theo = `Theo${letters} Huber`;
	const link = { from: elias, to: theo, type: 'aunt_uncle_niece_nephew' };
	await seedHousehold(page, [elias, theo], [link], { [elias]: 'male', [theo]: 'male' });
	const text = `Elias${letters} ist nicht der Onkel, sondern der Götti von Theo${letters}`;
	return { elias, theo, text };
}
const pageOf = (name: string) => `/contacts/${personIdOf(name)}`;
const LINKS_CARD = '#section-relationships';

test('uncle becomes godfather: one row says it for both pages, both pages show it, and undo puts it back', async ({
	page
}, testInfo) => {
	const { elias, theo, text } = await seedUncle(page);
	await page.setViewportSize(PIXEL_9_PRO);
	await sortOnHome(page, text, SHEET);
	const link = row(page, 'relationship');
	await expect(link).toHaveCount(1);
	await expect(link).toContainText('Change a relationship');
	const [first, godchild] = [elias, theo].map((name) => name.split(' ')[0]);
	const says = (name: string, before: string, after: string) =>
		new RegExp(`${name}:\\s+was ${before} →\\s*${after}`);
	await expect(fieldOf(link, 'atPerson')).toContainText(says(theo, 'Nephew', 'Godson'));
	await expect(fieldOf(link, 'atOther')).toContainText(says(elias, 'Uncle', 'Godfather'));
	await expect(link).toContainText(`On ${first}’s page`);
	await expect(link).toContainText(`On ${godchild}’s page`);
	await expect(link).toContainText('One relationship, shown on both pages.');
	await expect(link.getByRole('checkbox')).toBeChecked();
	await expect(proposals(page).getByTestId('proposal-moment')).not.toBeChecked();
	await fieldOf(link, 'atPerson').locator('[data-value]').click();
	await expect(link.getByRole('button', { name: 'Nephew and Godson' })).toBeVisible();
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expect(link).toBeVisible();
		await expectFitsWidth(page);
		if (width === 412)
			await proposals(page).screenshot({ path: testInfo.outputPath(`relation-${scheme}.png`) });
	});

	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText('1 item saved');
	const other = await page.context().newPage();
	await expectOnPage(other, pageOf(theo), [[LINKS_CARD, 'Godfather']]);
	await expect(other.locator(LINKS_CARD)).not.toContainText('Uncle');
	await expectOnPage(other, pageOf(elias), [[LINKS_CARD, 'Godson']]);

	await saved(page).getByRole('button', { name: 'Undo everything' }).click();
	await expect(saved(page).getByRole('heading')).toHaveText('Everything undone');
	await expectOnPage(other, pageOf(theo), [[LINKS_CARD, 'Uncle']]);
	await expect(other.locator(LINKS_CARD)).not.toContainText('Godfather');
});

test('Coffee with one person who is another’s sister keeps the moment and links the two', async ({
	page
}) => {
	const letters = runLetters();
	const julia = `Julia${letters} Frei`;
	const marco = `Marco${letters} Frei`;
	await seedHousehold(page, [julia, marco], [], { [julia]: 'female', [marco]: 'male' });
	await page.goto('/');
	await appReady(page);
	await field(page).pressSequentially('Kaffee mit ');
	await mention(page, `Julia${letters}`, new RegExp(julia));
	await field(page).pressSequentially(', sie ist die Schwester von ');
	await mention(page, `Marco${letters}`, new RegExp(marco));
	await sortButton(page).click();

	const link = row(page, 'relationship');
	await expect(link).toContainText('Add a relationship');
	await expect(fieldOf(link, 'atPerson')).toContainText(`${marco}: Brother`);
	await expect(fieldOf(link, 'atOther')).toContainText(`${julia}: Sister`);
	await expect(proposals(page).getByTestId('proposal-moment')).toBeChecked();
	await saveAll(page);
	await expectOnPage(page, pageOf(marco), [[LINKS_CARD, 'Sister']]);
	await expectOnPage(page, pageOf(julia), [
		[LINKS_CARD, 'Brother'],
		['#section-story', 'Kaffee mit']
	]);
});

test('someone joins a circle there is; an unknown one is said with a link and made nowhere', async ({
	page
}) => {
	const letters = runLetters();
	const julia = `Julia${letters} Frei`;
	const choir = `Chor${letters}`;
	await seedHousehold(page, [julia], [], {}, [{ name: choir, members: [] }]);
	await sortOnHome(page, `Julia${letters} ist jetzt im Kreis ${choir}.`);
	const joining = row(page, 'circle');
	await expect(joining).toContainText('Add to a circle');
	await expect(fieldOf(joining, 'circle')).toContainText(choir);
	await saveAll(page);
	await expect(async () => {
		await page.goto(pageOf(julia));
		await expect(page.getByRole('link', { name: choir }).first()).toBeVisible({ timeout: 1000 });
	}).toPass();

	// Joined already: nothing to add.
	await sortOnHome(page, `Julia${letters} ist jetzt im Kreis ${choir}.`);
	await expect(row(page, 'circle')).toHaveCount(0);

	const unknown = `Turnverein${letters}`;
	await sortOnHome(page, `Julia${letters} ist jetzt im Kreis ${unknown}.`);
	const line = proposals(page).getByTestId('proposal-unknown');
	await expect(line).toContainText(`Stella knows no circle “${unknown}”`);
	await expect(line.getByRole('link')).toHaveAttribute('href', pageOf(julia));
	await expect(proposals(page).locator('[data-proposal]')).toHaveCount(0);
	await page.goto('/circles');
	await appReady(page);
	await page.getByRole('searchbox', { name: 'Find a circle' }).fill(letters);
	await expect(page.getByTestId('circle-cards').getByRole('listitem')).toHaveCount(1);
});

test('a link that does not fit what Stella works out waits for the tick, and can be kept', async ({
	page
}) => {
	const letters = runLetters();
	const clara = `Clara${letters} Huber`;
	const anna = `Anna${letters} Huber`;
	const theo = `Theo${letters} Huber`;
	const links = [
		{ from: anna, to: theo, type: LINK.parentOf },
		{ from: anna, to: clara, type: LINK.siblingOf }
	];
	await seedHousehold(page, [clara, anna, theo], links, { [clara]: 'female', [theo]: 'male' });
	await sortOnHome(page, `Clara${letters} ist die Schwester von Theo${letters}.`);
	const link = row(page, 'relationship');
	await expect(link).toContainText(
		`Doesn’t fit: Stella works out Theo${letters} as Nephew, through ${anna}.`
	);
	const box = link.getByRole('checkbox');
	await expect(box).not.toBeChecked();
	await box.check();
	await saveAll(page);
	await expectOnPage(page, pageOf(theo), [[LINKS_CARD, 'Sister']]);
});

test('someone the text did not mean, picked by search, is weighed as well', async ({
	page
}, testInfo) => {
	const letters = runLetters();
	const clara = `Clara${letters} Huber`;
	const anna = `Anna${letters} Huber`;
	const theo = `Theo${letters} Huber`;
	const links = [
		{ from: anna, to: theo, type: LINK.parentOf },
		{ from: anna, to: clara, type: LINK.siblingOf }
	];
	await seedHousehold(page, [clara, anna, theo], links, { [clara]: 'female', [theo]: 'male' });
	await page.setViewportSize(PIXEL_9_PRO);
	await sortOnHome(page, `Clara${letters} ist die Schwester von Zorb${letters}.`, SHEET);
	const link = row(page, 'relationship');
	const other = fieldOf(link, 'with');
	await other.getByRole('button').first().click();
	await other.getByRole('searchbox', { name: 'Find someone' }).fill(`Theo${letters}`);
	await other.getByRole('button', { name: new RegExp(theo) }).click();
	await expect(link).toContainText(
		`Doesn’t fit: Stella works out Theo${letters} as Nephew, through ${anna}.`
	);
	await expect(link.getByRole('checkbox')).not.toBeChecked();
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expectFitsWidth(page);
		if (width === 412)
			await proposals(page).screenshot({ path: testInfo.outputPath(`picked-${scheme}.png`) });
	});
});

test('what takes a link, a circle or a tag off waits for the tick, and undo brings each back', async ({
	page
}) => {
	const { elias, theo } = await seedUncle(page);
	const [uncle, nephew] = [elias, theo].map((name) => name.split(' ')[0]);
	const letters = runLetters();
	const choir = `Chor${letters}`;
	const tag = `velo${letters}`;
	await seedHousehold(page, [], [], {}, [{ name: choir, members: [] }]);
	await sortOnHome(page, `${uncle} ist jetzt im Kreis ${choir}.`);
	await saveAll(page);
	await page.goto(pageOf(elias));
	await appReady(page);
	await addTag(page, tag);

	await sortOnHome(
		page,
		`${uncle} ist nicht der Onkel von ${nephew}. ${uncle} ist nicht mehr im Kreis ${choir}. ${uncle} trägt den Tag ${tag} nicht mehr.`
	);
	for (const kind of ['relationship', 'circle', 'tag'] as const) {
		const box = row(page, kind).getByRole('checkbox');
		await expect(box).not.toBeChecked();
		await box.check();
	}
	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText('3 items saved');
	const other = await page.context().newPage();
	await other.goto(pageOf(elias));
	await expect(other.getByRole('heading', { name: elias })).toBeVisible();
	await expect(other.getByRole('link', { name: choir })).toHaveCount(0);
	await expect(other.getByText(tag)).toHaveCount(0);
	await expect(other.getByText('Nephew', { exact: true })).toHaveCount(0);

	await saved(page).getByRole('button', { name: 'Undo everything' }).click();
	await expect(saved(page).getByRole('heading')).toHaveText('Everything undone');
	await expectOnPage(other, pageOf(elias), [[LINKS_CARD, 'Nephew']]);
	await expect(other.getByRole('link', { name: choir }).first()).toBeVisible();
	await expect(other.getByText(tag).first()).toBeVisible();
});

test('a couple parts with the day said, and a link nobody has cannot be ticked', async ({
	page
}) => {
	const letters = runLetters();
	const lea = `Lea${letters} Roth`;
	const ben = `Ben${letters} Roth`;
	await seedHousehold(page, [lea, ben], [{ from: lea, to: ben, type: LINK.partnerOf }]);
	const text = `Lea${letters} hat sich gestern von Ben${letters} getrennt.`;
	await sortOnHome(page, text);
	const link = row(page, 'relationship');
	await expect(link).toContainText('End a relationship');
	await expect(fieldOf(link, 'ended')).toContainText('14 June 2050');
	await saveAll(page);
	await expectOnPage(page, pageOf(ben), [[LINKS_CARD, /former/i]]);

	await sortOnHome(page, text);
	await expect(link).toContainText('Stella knows no such relationship.');
	await expect(link.getByRole('checkbox')).toHaveCount(0);
});

for (const viewport of [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
]) {
	test(`links, circles and tags fit at ${viewport.width} px, their choices open`, async ({
		page
	}) => {
		await page.setViewportSize(viewport);
		const { elias, theo, text } = await seedUncle(page);
		const [first] = elias.split(' ');
		const unknown = `Turnverein${runLetters()}`;
		await page.goto('/?compose');
		await appReady(page);
		await field(page).fill(
			`${text}. ${first} ist jetzt im Kreis ${unknown}. ${first} bekommt den Tag ${unknown}.`
		);
		await sortButton(page).click();
		await fieldOf(row(page, 'relationship'), 'atPerson').locator('[data-value]').click();
		await expect(proposals(page).getByRole('button', { name: 'Nephew and Godson' })).toBeVisible();
		await expect(proposals(page).getByTestId('proposal-unknown')).toHaveCount(2);
		await expectFitsWidth(page);
		for (const name of [elias, theo]) {
			await page.goto(pageOf(name));
			await expect(page.locator(LINKS_CARD)).toBeVisible();
			await expectFitsWidth(page);
		}
	});
}

/** The page of the person called `name`, once the list shows them. */
async function pageOfListed(page: Page, name: string): Promise<string> {
	const link = page.getByRole('link', { name }).first();
	await expect(async () => {
		await page.goto('/contacts');
		await expect(link).toBeVisible({ timeout: 1000 });
	}).toPass();
	const href = await link.getAttribute('href');
	if (!href) throw new Error(`No page for ${name}`);
	return href;
}

const ADD_PERSON = 'Add a new person';
const newPersonRow = (page: Page) => row(page, 'person');
const firstNameOf = (page: Page) =>
	fieldOf(newPersonRow(page), 'firstName').locator('[data-value]');
const lastNameOf = (page: Page) => fieldOf(newPersonRow(page), 'lastName').locator('[data-value]');

/** Oskar and Clara with the ideas and the outing a text may mean; the telescope is on Oskar's page. */
async function seedRecords(page: Page, ideas: readonly string[] = ['Teleskop']) {
	const letters = runLetters();
	const oskar = `Oskar${letters} Roth`;
	const clara = `Clara${letters} Roth`;
	const titles = ideas.map((idea) => `${idea} ${letters}`);
	const zoo = `Zoo ${letters}`;
	await seedHousehold(
		page,
		[oskar, clara],
		[],
		{},
		[],
		[],
		[],
		{},
		{},
		{},
		{ [oskar]: titles.map((title) => ({ title })) },
		{ [oskar]: [{ title: zoo }] }
	);
	return { oskar, clara, first: `Oskar${letters}`, giver: `Clara${letters}`, titles, zoo, letters };
}
const IDEAS_TAB = { name: 'Ideas' } as const;

test('a gift bought is marked on its idea, with where it is kept, and undo gives the idea back', async ({
	page
}) => {
	const { oskar, first, titles } = await seedRecords(page);
	await sortOnHome(page, `Das ${titles[0]} für ${first} ist gekauft`);
	const bought = row(page, 'gift');
	await expect(bought).toHaveCount(1);
	await expect(bought).toContainText('Mark a gift as bought');
	await expect(bought.getByRole('checkbox')).toBeChecked();
	await fieldOf(bought, 'place').locator('[data-value]').click();
	await page.keyboard.type('Attic, box 3');
	await page.keyboard.press('Enter');
	await expect(fieldOf(bought, 'place')).toContainText('Attic, box 3');
	await saveAll(page);

	const other = await page.context().newPage();
	const ideas = async () => {
		await other.goto(pageOf(oskar));
		await appReady(other);
		const card = other.locator('#section-gifts');
		await card.getByRole('tab', IDEAS_TAB).click();
		return card.getByRole('tabpanel');
	};
	await expect(await ideas()).toContainText('Attic, box 3');

	await saved(page).getByRole('button', { name: 'Undo everything' }).click();
	await expect(saved(page).getByRole('heading')).toHaveText('Everything undone');
	const back = await ideas();
	await expect(back).toContainText(titles[0] ?? '');
	await expect(back).not.toContainText('Attic, box 3');
});

test('a gift given on the one idea of its title marks that idea given instead of adding a gift', async ({
	page
}) => {
	const { oskar, first, titles } = await seedRecords(page);
	await sortOnHome(page, `Wir haben ${first} gestern ein ${titles[0]} geschenkt`);
	const given = row(page, 'gift');
	await expect(given).toHaveCount(1);
	await expect(given).toContainText('Mark a gift idea as given');
	await expect(given).toContainText('From the idea of');
	await expect(given.getByRole('checkbox')).toBeChecked();
	await saveAll(page);

	const tab = await givenTab(page, pageOf(oskar), titles[0] ?? '');
	await expect(tab.getByText(titles[0] ?? '')).toHaveCount(1);
	await page.locator('#section-gifts').getByRole('tab', IDEAS_TAB).click();
	await expect(page.locator('#section-gifts').getByRole('tabpanel')).not.toContainText(
		titles[0] ?? ''
	);
});

test('two removals wait for the tick, and undo puts each record back as it was', async ({
	page
}) => {
	const { oskar, first, titles, zoo } = await seedRecords(page);
	await sortOnHome(
		page,
		`Lösch die Geschenkidee ${titles[0]} bei ${first}. Lösch den Ausflug ${zoo} bei ${first}.`
	);
	for (const kind of ['gift', 'plan'] as const) {
		const box = row(page, kind).getByRole('checkbox');
		await expect(box).not.toBeChecked();
		await box.check();
	}
	await expect(proposals(page).getByRole('heading', { name: /Removing/ })).toBeVisible();
	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText('2 items saved');

	const other = await page.context().newPage();
	await other.goto(pageOf(oskar));
	await expect(other.getByText(titles[0] ?? '')).toHaveCount(0);
	await expect(other.getByText(zoo)).toHaveCount(0);

	await saved(page).getByRole('button', { name: 'Undo everything' }).click();
	await expect(saved(page).getByRole('heading')).toHaveText('Everything undone');
	await expectOnPage(other, pageOf(oskar), [['#section-gifts', titles[0] ?? '']]);
});

test('a yearly date said to go is found, ticked on removal, and gone from the page', async ({
	page
}) => {
	const letters = runLetters();
	const oskar = `Oskar${letters} Roth`;
	await seedHousehold(page, [oskar], [], {}, [], [], [], {}, {}, {}, {}, {}, [], {
		[oskar]: [{ kind: 'anniversary', date: '--05-01', remind: true }]
	});
	await sortOnHome(page, `Lösch den Jahrestag Hochzeitstag bei Oskar${letters}`);
	const date = row(page, 'date');
	await expect(date).toContainText('Remove a yearly date');
	await expect(date.getByTestId('proposal-no-record')).toHaveCount(0);
	const box = date.getByRole('checkbox');
	await expect(box).not.toBeChecked();
	await box.check();
	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText('1 item saved');
});

test('with nothing found the row says so without a box, and offers to add it instead', async ({
	page
}) => {
	const { first } = await seedRecords(page);
	await sortOnHome(
		page,
		`Das Rezept an ${first} ist verschickt. Lösch die Geschenkidee Mikroskop bei ${first}.`
	);
	const done = row(page, 'todo');
	await expect(done.getByTestId('proposal-no-record')).toHaveText(
		`Stella finds no to-do “Rezept” for ${first}`
	);
	await expect(done.getByRole('checkbox')).toHaveCount(0);
	const removal = row(page, 'gift');
	await expect(removal.getByTestId('proposal-no-record')).toContainText(
		'Stella finds no gift idea'
	);
	await expect(removal.getByTestId('proposal-instead')).toHaveCount(0);
	await expect(removal.getByRole('checkbox')).toHaveCount(0);

	await done.getByTestId('proposal-instead').click();
	await expect(row(page, 'todo')).toContainText('Add a to-do');
	await expect(row(page, 'todo').getByRole('checkbox')).toBeChecked();
});

for (const viewport of [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
]) {
	test(`changes to records fit at ${viewport.width} px, their question open`, async ({ page }) => {
		await page.setViewportSize(viewport);
		const { oskar, first, titles } = await seedRecords(page, ['Teleskop', 'Teleskop gross']);
		await page.goto('/?compose');
		await appReady(page);
		await field(page).fill(
			`Lösch die Geschenkidee Teleskop bei ${first}. Das Rezept an ${first} ist verschickt. Das Mikroskop für ${first} ist gekauft.`
		);
		await sortButton(page).click();
		await expect(proposals(page).getByTestId('record-pick')).toBeVisible();
		await expect(proposals(page).getByTestId('proposal-no-record')).toHaveCount(2);
		await expectFitsWidth(page);
		await proposals(page).getByTestId('record-pick').getByRole('button').first().click();
		await expectFitsWidth(page);
		await page.goto(pageOf(oskar));
		await expect(page.getByText(titles[0] ?? '')).toBeVisible();
		await expectFitsWidth(page);
	});
}

for (const viewport of [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
]) {
	test(`a name nobody knows becomes a person with their gift idea and moment at ${viewport.width} px`, async ({
		page
	}) => {
		await page.setViewportSize(viewport);
		const last = surname();
		const name = `Yara ${last}`;
		const gift = `head torch ${runLetters()}`;
		await sortOnHome(page, `${name} would like a ${gift}`, '/?compose');

		await expect(newPersonRow(page)).toContainText(ADD_PERSON);
		await expect(newPersonRow(page)).toContainText('Nobody in Stella has this or a similar name.');
		await expect(firstNameOf(page)).toHaveText('Yara');
		await expect(lastNameOf(page)).toHaveText(last);
		await expectFitsWidth(page);

		// Left out, their rows wait for them.
		await keep(page, name).uncheck();
		await expect(row(page, 'gift')).toContainText('Add the new person first.');
		await expect(row(page, 'gift').getByRole('checkbox')).toBeDisabled();
		await expect(primary(page)).toHaveText(/^\s*Nothing ticked/);
		await keep(page, name).check();

		await expect(primary(page)).toHaveText(/^\s*Save 3 items/);
		await saveAll(page);
		await expect(saved(page)).toContainText(`${ADD_PERSON}: ${name}`);
		await expectFitsWidth(page);
		const url = await pageOfListed(page, name);
		await expectOnPage(page, url, [['[data-testid="gift-ideas"]', `a ${gift}`]]);
		await expect(page.locator('#section-story')).toContainText(gift);
		await expectFitsWidth(page);
	});
}

test('Undo everything takes a new person away again, with their gift and moment', async ({
	page
}) => {
	const name = `Yara ${surname()}`;
	const text = `${name} would like a head torch ${runLetters()}`;
	await sortOnHome(page, text);
	await saveAll(page);
	const url = await pageOfListed(page, name);
	await sortOnHome(page, text);
	// Now on record, so nobody is proposed as new.
	await expect(row(page, 'gift')).toBeVisible();
	await expect(newPersonRow(page)).toHaveCount(0);

	const other = `Yara ${surname()}`;
	const second = `${other} would like a kite ${runLetters()}`;
	await sortOnHome(page, second);
	await saveAll(page);
	await saved(page).getByRole('button', { name: 'Undo everything' }).click();
	await expect(saved(page).getByRole('heading')).toHaveText('Everything undone');
	await expect(saved(page)).not.toContainText('stays');
	await expect(field(page)).toHaveValue(second);
	await expect(async () => {
		await page.goto('/contacts');
		await expect(page.locator(`a[href="${url}"]`).first()).toBeVisible({ timeout: 1000 });
		await expect(page.getByRole('link', { name: other })).toHaveCount(0, { timeout: 1000 });
	}).toPass();
});

test('a first name nobody has is asked about, and can be added as a new person', async ({
	page
}) => {
	const first = `Yara${runLetters()}${runLetters()}`;
	await sortOnHome(page, `${first} would like a head torch`);
	await expect(newPersonRow(page)).toHaveCount(0);

	await proposals(page).locator(`[data-proposal-open="${first}"]`).click();
	await proposals(page).getByRole('button', { name: 'Add as a new person' }).click();
	await expect(newPersonRow(page)).toContainText('Add a last name.');
	await expect(row(page, 'gift')).toContainText('Add the new person first.');

	await lastNameOf(page).click();
	const editor = fieldOf(newPersonRow(page), 'lastName').locator('input, textarea');
	await editor.fill('Stein');
	await editor.press('Enter');
	await expect(primary(page)).toHaveText(/^\s*Save 3 items/);
	await saveAll(page);
	const url = await pageOfListed(page, `${first} Stein`);
	await expectOnPage(page, url, [['[data-testid="gift-ideas"]', 'a head torch']]);
});

test('the records rows read on a phone in both colour schemes: found, several, none and a removal', async ({
	page
}, testInfo) => {
	const { first, giver, titles, zoo } = await seedRecords(page, ['Teleskop', 'Teleskop gross']);
	await page.setViewportSize(PIXEL_9_PRO);
	await sortOnHome(
		page,
		`Das Rezept an ${first} ist verschickt. Lösch die Geschenkidee Teleskop bei ${first}. Lösch den Ausflug ${zoo} bei ${first}. ${giver} hat ${first} gestern ein ${titles[1]} geschenkt`,
		SHEET
	);
	await expect(row(page, 'gift')).toHaveCount(2);
	await expect(proposals(page).getByTestId('record-pick')).toBeVisible();
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expectFitsWidth(page);
		if (width === 412)
			await proposals(page).screenshot({ path: testInfo.outputPath(`records-${scheme}.png`) });
	});
});

test('somebody added meanwhile is offered by name, and a second one is added knowingly', async ({
	page,
	context
}) => {
	const name = `Yara ${surname()}`;
	await sortOnHome(page, `${name} would like a head torch`);
	await expect(newPersonRow(page)).toContainText('Nobody in Stella has this or a similar name.');

	const meanwhile = await context.newPage();
	await sortOnHome(meanwhile, `${name} would like a kite`);
	await saveAll(meanwhile);
	await meanwhile.close();

	await primary(page).click();
	await expect(proposals(page)).toContainText('Changed meanwhile, so nothing was saved.');
	await newPersonRow(page).locator(`[data-proposal-open="${name}"]`).click();
	const answers = newPersonRow(page).locator('[id$="-who"]');
	await expect(answers.getByRole('button', { name })).toBeVisible();

	await answers.getByRole('button', { name: 'Add as a new person' }).click();
	await expect(newPersonRow(page)).toContainText(ADD_PERSON);
	await expect(newPersonRow(page)).not.toContainText('Nobody in Stella has');
});

/** Whatever Save says at the moment: a delete or a merge puts its own words on it. */
const saveButton = (page: Page) => page.getByTestId('composer-save');

test('an archive hides the person from the list, and undo brings them back', async ({
	page
}, testInfo) => {
	const { first, last, url } = await addOwnPerson(page);
	await page.setViewportSize(PIXEL_9_PRO);
	await sortOnHome(page, `Archiviere ${first} ${last}.`, SHEET);
	const archive = row(page, 'archive');
	await expect(archive).toContainText('Archive a person');
	// The text only proposes it: nothing is saved without the member's tick.
	const box = archive.getByRole('checkbox');
	await expect(box).not.toBeChecked();
	await expect(primary(page)).toHaveText(/^\s*Nothing ticked/);
	await expect(primary(page)).toBeDisabled();
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expectFitsWidth(page);
		if (width === 412)
			await page.screenshot({ path: testInfo.outputPath(`archive-${scheme}.png`) });
	});
	for (const viewport of [
		{ width: 360, height: 800 },
		{ width: 390, height: 844 },
		{ width: 1194, height: 834 }
	]) {
		await page.setViewportSize(viewport);
		await expect(archive).toBeVisible();
		await expectFitsWidth(page);
	}
	await box.check();
	await saveAll(page);
	await expect(saved(page).getByRole('listitem')).toContainText(`${first} ${last}`);

	const other = await page.context().newPage();
	const marker = other.getByText('Archived', { exact: true });
	await other.goto(url);
	await expect(marker.first()).toBeVisible();

	await saved(page).getByRole('button', { name: 'Undo everything' }).click();
	await expect(saved(page).getByRole('heading')).toHaveText('Everything undone');
	await other.goto(url);
	await expect(other.getByRole('heading', { level: 1 })).toContainText(first);
	await expect(marker).toHaveCount(0);
});

test('Felix Berger is deleted alone, by a button that names them, with what is lost said before and no undo after', async ({
	page
}, testInfo) => {
	// Their own per attempt, so a retry deletes somebody still there.
	const felix = `Felix Berger${runLetters()}`;
	const friend = `Nora Berger${runLetters()}`;
	await seedHousehold(page, [felix, friend], [{ from: felix, to: friend, type: LINK.partnerOf }]);
	await page.setViewportSize(PIXEL_9_PRO);
	const [, last] = friend.split(' ');
	await sortOnHome(
		page,
		`Please delete ${felix} altogether. Nora ${last} would like a kite.`,
		SHEET
	);
	const deletion = row(page, 'delete');
	const box = deletion.getByRole('checkbox');
	await expect(deletion).toContainText('Will be lost');
	await expect(fieldOf(deletion, 'lost')).toContainText('1 relationship');
	await expect(deletion).toContainText('This can’t be undone. Archiving only hides Felix.');
	await expect(box).not.toBeChecked();
	await expect(proposals(page).getByTestId('proposal-moment')).toHaveCount(0);
	const kite = row(page, 'gift').getByRole('checkbox');
	await expect(kite).toBeChecked();

	await box.check();
	await expect(kite).not.toBeChecked();
	await expect(saveButton(page)).toHaveText(new RegExp(`^\\s*Delete ${felix} for good`));
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expectFitsWidth(page);
		if (width === 412) await page.screenshot({ path: testInfo.outputPath(`delete-${scheme}.png`) });
	});
	for (const viewport of [
		{ width: 360, height: 800 },
		{ width: 390, height: 844 },
		{ width: 1194, height: 834 }
	]) {
		await page.setViewportSize(viewport);
		await expectFitsWidth(page);
	}

	await saveButton(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText('Done');
	await expect(saved(page)).toContainText(felix);
	await expect(saved(page).getByRole('button', { name: 'Undo everything' })).toHaveCount(0);
	const response = await page.goto(pageOf(felix));
	expect(response?.status()).toBe(404);
	// The gift idea unticked by the delete was not written along.
	await page.goto(pageOf(friend));
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Nora');
	await expect(page.getByText('kite')).toHaveCount(0);
});

test('a delete of a name nobody has asks who is meant and offers to add nobody', async ({
	page
}) => {
	const name = `Yara Stein${runLetters()}`;
	await sortOnHome(page, `Delete ${name}`);
	const deletion = row(page, 'delete');
	await deletion.locator(`[data-proposal-open="${name}"]`).click();
	const answers = deletion.locator('[id$="-who"]');
	await expect(answers).toBeVisible();
	await expect(answers.getByRole('button', { name: 'Add as a new person' })).toHaveCount(0);
	await expect(deletion.getByRole('checkbox')).toBeDisabled();
	await expect(newPersonRow(page)).toHaveCount(0);
});

test('Archive instead turns a delete into an archive', async ({ page }) => {
	const { first, last } = await addOwnPerson(page);
	await sortOnHome(page, `Delete ${first} ${last}`);
	await row(page, 'delete').getByRole('button', { name: 'Archive instead' }).click();
	await expect(row(page, 'delete')).toHaveCount(0);
	await expect(row(page, 'archive').getByRole('checkbox')).toBeChecked();
	await expect(proposals(page).getByTestId('proposal-moment')).toBeVisible();
	await expect(primary(page)).toHaveText(/^\s*Save 1 item/);
});

test('counts changed meanwhile stop a delete, and the row shows the new ones', async ({ page }) => {
	const name = `Felix Berger${runLetters()}`;
	await seedHousehold(page, [name]);
	await sortOnHome(page, `Delete ${name}`);
	const deletion = row(page, 'delete');
	await expect(fieldOf(deletion, 'lost')).toContainText('nothing on record');

	const other = await page.context().newPage();
	await sortOnHome(other, `${name} would like a kite.`);
	await other.getByTestId('proposal-moment').uncheck();
	await saveAll(other);

	await deletion.getByRole('checkbox').check();
	await saveButton(page).click();
	await expect(proposals(page)).toContainText('Changed meanwhile, so nothing was saved.');
	await expect(fieldOf(deletion, 'lost')).toContainText('1 gift idea');
	await expect(deletion.getByRole('checkbox')).not.toBeChecked();
	await other.goto(pageOf(name));
	await expect(other.getByRole('heading', { level: 1 })).toContainText('Felix');
});

test('a merge keeps the one with more on record, Swap turns it round, and the button names both', async ({
	page
}, testInfo) => {
	const letters = runLetters();
	const lea = `Lea${letters} Roth`;
	const ben = `Ben${letters} Roth`;
	await seedHousehold(
		page,
		[lea, ben],
		[],
		{},
		[],
		[],
		[],
		{},
		{},
		{},
		{
			[ben]: [{ title: 'Kite' }]
		}
	);
	await page.setViewportSize(PIXEL_9_PRO);
	await sortOnHome(page, `${lea.split(' ')[0]} is the same person as ${ben.split(' ')[0]}`, SHEET);
	const merge = row(page, 'merge');
	await expect(fieldOf(merge, 'stays')).toContainText(ben);
	await expect(fieldOf(merge, 'goes')).toContainText(lea);
	await expect(fieldOf(merge, 'joined')).toContainText('nothing on record');
	await merge.getByRole('button', { name: 'Swap' }).click();
	await expect(fieldOf(merge, 'stays')).toContainText(lea);
	await expect(fieldOf(merge, 'joined')).toContainText('1 gift idea');
	await merge.getByRole('checkbox').check();
	await expect(saveButton(page)).toHaveText(new RegExp(`^\\s*Merge ${ben} into ${lea}`));
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expectFitsWidth(page);
		if (width === 412) await page.screenshot({ path: testInfo.outputPath(`merge-${scheme}.png`) });
	});

	await saveButton(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText('Done');
	await expect(saved(page).getByRole('listitem')).toHaveText(`Merge two people: ${ben}, ${lea}`);
	expect((await page.goto(pageOf(ben)))?.status()).toBe(404);
	await expectOnPage(page, pageOf(lea), [['#section-gifts', 'Kite']]);
});

test('a private person goes into a shared one only once the row’s own question is ticked', async ({
	page
}) => {
	const letters = runLetters();
	const kept = `Ben${letters} Roth`;
	const hidden = `Lea${letters} Roth`;
	await seedHousehold(
		page,
		[hidden, kept],
		[],
		{},
		[],
		[],
		[],
		{},
		{},
		{},
		{ [kept]: [{ title: 'Kite' }] },
		{},
		[hidden]
	);
	await page.setViewportSize(PIXEL_9_PRO);
	await sortOnHome(
		page,
		`${hidden.split(' ')[0]} is the same person as ${kept.split(' ')[0]}`,
		SHEET
	);
	const merge = row(page, 'merge');
	const reveal = merge.getByTestId('proposal-reveal');
	const box = merge.getByRole('checkbox').last();
	await expect(merge).toContainText('This will become visible to everyone');
	await expect(reveal).not.toBeChecked();
	await expect(box).toBeDisabled();
	await expectFitsWidth(page);

	await reveal.check();
	await expect(box).toBeEnabled();
	await expect(box).not.toBeChecked();
	await box.check();
	await saveButton(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText('Done');
	// The first one named is the one who goes; the line still names both.
	await expect(saved(page).getByRole('listitem')).toHaveText(
		`Merge two people: ${hidden}, ${kept}`
	);
	expect((await page.goto(pageOf(hidden)))?.status()).toBe(404);
	await expectOnPage(page, pageOf(kept), [['#section-gifts', 'Kite']]);
});

test('for a member who is no admin a delete has no box and says why', async ({ page, browser }) => {
	const name = `Felix Berger${runLetters()}`;
	await seedHousehold(page, [name]);
	const nina = await signInAsNina(browser);
	await sortOnHome(nina, `Delete ${name}`);
	const deletion = row(nina, 'delete');
	await expect(deletion).toContainText('Only an admin can do this.');
	await expect(deletion.getByRole('checkbox')).toHaveCount(0);
	await nina.context().close();
});

/** Looks at the open rows at each width the screen has to fit. */
async function fitsEveryWidth(page: Page): Promise<void> {
	for (const [width, height] of [
		[360, 800],
		[390, 844],
		[1194, 834]
	] as const) {
		await page.setViewportSize({ width, height });
		await expectFitsWidth(page);
	}
}

test('a gift two people wish for is one row and files an idea on each', async ({ page }) => {
	const one = await addOwnPerson(page);
	const two = await addOwnPerson(page);
	const title = `Zelt ${runLetters()}`;
	await sortOnHome(page, `${one.first} und ${two.first} wünschen sich ein ${title}`);

	await expect(proposals(page).locator('[data-proposal]')).toHaveCount(1);
	await expect(titleOf(row(page, 'group'))).toHaveText(title);
	await expect(fieldOf(row(page, 'group'), 'with')).toContainText(two.first);
	await fitsEveryWidth(page);
	await saveAll(page);

	for (const { url } of [one, two])
		await expectOnPage(page, url, [['[data-testid="gift-ideas"]', title]]);
});

test('presents bought ahead become one stock item of three', async ({ page }) => {
	const title = `Lego-Sets ${runLetters()}`;
	await sortOnHome(page, `Ich habe 3 ${title} auf Vorrat gekauft`);

	await expect(row(page, 'stock')).toContainText('Stock');
	await expect(titleOf(row(page, 'stock'))).toHaveText(title);
	await expect(fieldOf(row(page, 'stock'), 'count')).toContainText('3');
	// The stock item is about nobody, so there is no moment to keep.
	await expect(proposals(page)).toContainText('Mention someone to keep the moment.');
	await fitsEveryWidth(page);
	await saveAll(page);
	await expect(saved(page)).toContainText(`3 × ${title}`);

	await expect(async () => {
		await page.goto('/gifts/stock');
		await expect(page.getByText(title)).toBeVisible({ timeout: 1000 });
	}).toPass();
});

test('a phone call is logged on the person and counts as the last contact', async ({ page }) => {
	const { first, url } = await addOwnPerson(page);
	await sortOnHome(page, `Gestern mit ${first} telefoniert`);

	await expect(fieldOf(row(page, 'log'), 'logKind')).toContainText('Call');
	await fitsEveryWidth(page);
	await saveAll(page);

	await expect(async () => {
		await page.goto(url);
		await expect(page.locator('#section-story')).toContainText('Call', { timeout: 1000 });
		await expect(page.getByText('Last contact')).toBeVisible({ timeout: 1000 });
	}).toPass();
});

test('a giver is put on an idea still open', async ({ page }) => {
	const receiver = await addOwnPerson(page);
	const giver = await addOwnPerson(page);
	const title = `Teleskop ${runLetters()}`;
	await sortOnHome(page, `${receiver.first} wünscht sich ${title}`);
	await saveAll(page);
	await expectOnPage(page, receiver.url, [['[data-testid="gift-ideas"]', title]]);

	await sortOnHome(page, `${giver.first} schenkt ${receiver.first} das ${title}`);
	await expect(titleOf(row(page, 'gift'))).toHaveCount(0);
	await expect(fieldOf(row(page, 'gift'), 'from')).toContainText(giver.first);
	await fitsEveryWidth(page);
	await saveAll(page);

	await expect(async () => {
		await page.goto(receiver.url);
		await expect(giftIdea(page, title)).toContainText(giver.first, { timeout: 1000 });
	}).toPass();

	// Somebody else: who gave so far shows as replaced, and with nobody picked the row waits.
	const other = await addOwnPerson(page);
	await sortOnHome(page, `${other.first} schenkt ${receiver.first} das ${title}`);
	const from = fieldOf(row(page, 'gift'), 'from');
	await expect(from.getByTestId('proposal-previous')).toContainText(giver.first);
	await from.getByRole('button', { name: other.first }).click();
	await proposals(page).getByRole('button', { name: 'None of these' }).click();
	await expect(row(page, 'gift')).toContainText('Pick who gives it.');
	await expect(from.getByRole('button', { name: 'Nobody' })).toBeVisible();
	await fitsEveryWidth(page);

	// The member alone is the household, told on the row and saved as such.
	await sortOnHome(page, `Ich schenke ${receiver.first} das ${title}`);
	await expect(from).toContainText('Us');
	await saveAll(page);
	await expect(async () => {
		await page.goto(receiver.url);
		await expect(giftIdea(page, title)).toContainText('We are giving it', { timeout: 1000 });
	}).toPass();
});

/** Saves a text that holds nothing but the moment. */
async function keepMoment(page: Page, text: string): Promise<void> {
	await sortOnHome(page, text);
	await primary(page).click();
	await expect(page.getByTestId('toasts').getByText('Moment saved', { exact: true })).toBeVisible();
}

test('a word in an own moment is put right, and undo brings the old text back', async ({
	page
}) => {
	const { first, url } = await addOwnPerson(page);
	const wrong = `Kino${runLetters()}`;
	const right = `Theater${runLetters()}`;
	await keepMoment(page, `Mit ${first} im ${wrong} gewesen`);
	await expectOnPage(page, url, [['#section-story', new RegExp(wrong)]]);

	await sortOnHome(page, `Im Moment von heute mit ${first} steht ${wrong}, richtig ist ${right}`);
	const change = row(page, 'journal');
	await expect(change).toContainText('Change a moment');
	const text = fieldOf(change, 'text');
	await expect(text.getByTestId('proposal-previous')).toContainText(wrong);
	await expect(text.locator('[data-value]')).toContainText(right);
	await expect(change.getByRole('checkbox')).toBeChecked();
	await saveAll(page);

	const other = await page.context().newPage();
	await expectOnPage(other, url, [['#section-story', new RegExp(right)]]);
	await expect(other.locator('#section-story')).not.toContainText(wrong);

	await saved(page).getByRole('button', { name: 'Undo everything' }).click();
	await expect(saved(page).getByRole('heading')).toHaveText('Everything undone');
	await expectOnPage(other, url, [['#section-story', new RegExp(wrong)]]);
	await expect(other.locator('#section-story')).not.toContainText(right);
});

test('Shift+Enter writes a line break into a moment’s text, and the save keeps it', async ({
	page
}) => {
	const { first } = await addOwnPerson(page);
	const [wrong, right] = [`Kino${runLetters()}`, `Theater${runLetters()}`];
	await keepMoment(page, `Mit ${first} im ${wrong} gewesen`);

	await sortOnHome(page, `Im Moment von heute mit ${first} steht ${wrong}, richtig ist ${right}`);
	const text = fieldOf(row(page, 'journal'), 'text');
	await text.locator('[data-value]').click();
	const editor = text.getByRole('textbox');
	await expect(editor).toBeFocused();
	// The editor has a ring of its own, so the card around it keeps the quiet one (§5.9).
	const card = page.locator('form:has([data-moment-body])');
	const quiet = await card.evaluate((el) => {
		const probe = document.createElement('i');
		probe.style.color = 'color-mix(in oklab, var(--primary) 40%, transparent)';
		el.append(probe);
		const colour = getComputedStyle(probe).color;
		probe.remove();
		return colour;
	});
	await expect
		.poll(() => card.evaluate((el) => getComputedStyle(el).boxShadow))
		.toContain(`${quiet} 0px 0px 0px 2px`);
	await editor.press('ControlOrMeta+End');
	await editor.press('Shift+Enter');
	await editor.pressSequentially('Danach Pizza');
	const written = `Mit ${first} im ${right} gewesen\nDanach Pizza`;
	await expect(editor).toHaveValue(written);
	await editor.press('Enter');
	await expect(editor).toHaveCount(0);
	await saveAll(page);

	// Read again from the record: the next correction starts from the text as it was saved.
	await sortOnHome(page, `Im Moment von heute mit ${first} steht Pizza, richtig ist Pasta`);
	await text.locator('[data-value]').click();
	await expect(editor).toHaveValue(written.replace('Pizza', 'Pasta'));
});

test('a moment with a photo has no box and leads to its page', async ({ page }) => {
	const { first, url } = await addOwnPerson(page);
	const place = `Kino${runLetters()}`;
	await page.goto('/');
	await appReady(page);
	await field(page).fill(`Mit ${first} im ${place} gewesen`);
	await addDevicePhoto(page);
	await sortButton(page).click();
	await expect(proposals(page)).toBeVisible();
	await primary(page).click();
	await expect(page.getByTestId('toasts').getByText('Moment saved', { exact: true })).toBeVisible();
	const journal = `${new URL(url).pathname}/journal`;
	const entry = page.locator('article', { hasText: place });
	await expect(async () => {
		await page.goto(journal);
		await expect(entry.locator('img[src^="/media/"]')).toHaveCount(1, { timeout: 1000 });
	}).toPass();

	await sortOnHome(page, `Lösch den Moment von heute mit ${first}`);
	const removal = row(page, 'journal');
	await expect(removal).toContainText('This moment holds photos, so it stays.');
	await expect(removal.getByRole('checkbox')).toHaveCount(0);
	await removal.getByRole('link', { name: 'Open the moment' }).click();
	await expect(page).toHaveURL(new RegExp(`${journal}#entry-.+$`));
	await expect(entry).toBeVisible();
});

test('a day without a moment is named, without a box', async ({ page }) => {
	const { first } = await addOwnPerson(page);
	await keepMoment(page, `Mit ${first} im Kino gewesen`);

	await sortOnHome(page, `Lösch den Moment von gestern mit ${first}`);
	const removal = row(page, 'journal');
	await expect(removal.getByTestId('proposal-no-record')).toHaveText(
		new RegExp(`^Stella finds no moment with ${first} on Tue,? 14 June 2050$`)
	);
	await expect(removal.getByRole('checkbox')).toHaveCount(0);
});

test('of two moments that fit the row asks which, each told by its day', async ({ page }) => {
	const { first, url } = await addOwnPerson(page);
	const [wrong, right] = [`Kino${runLetters()}`, `Theater${runLetters()}`];
	await keepMoment(page, `Mit ${first} im ${wrong} am Morgen`);
	await sortOnHome(page, `Mit ${first} im ${wrong} am Abend`);
	const day = composer(page).getByRole('button', { name: /^Day: / });
	await day.click();
	await page.getByRole('menuitemradio', { name: 'Yesterday' }).click();
	await expect(day).toHaveAccessibleName('Day: Yesterday');
	await primary(page).click();
	await expect(page.getByTestId('toasts').getByText('Moment saved', { exact: true })).toBeVisible();

	// No day it can place, so the words alone find both.
	await sortOnHome(page, `Im Moment neulich mit ${first} steht ${wrong}, richtig ist ${right}`);
	const change = row(page, 'journal');
	const choices = change.getByTestId('record-pick').getByRole('button');
	await expect(choices).toHaveCount(2);
	for (const [time, on] of [
		['am Morgen', 'Wed,? 15 June 2050'],
		['am Abend', 'Tue,? 14 June 2050']
	])
		await expect(choices.filter({ hasText: time })).toHaveText(
			new RegExp(`im ${wrong} ${time}\\s*${on}$`)
		);
	await choices.filter({ hasText: 'am Abend' }).click();
	await expect(fieldOf(change, 'text').locator('[data-value]')).toContainText(`${right} am Abend`);
	await saveAll(page);
	await expectOnPage(page, url, [
		['#section-story', new RegExp(`${right} am Abend`)],
		['#section-story', new RegExp(`${wrong} am Morgen`)]
	]);
});

for (const viewport of [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
]) {
	test(`own words, a description and a gender fit at ${viewport.width} px, their text open`, async ({
		page
	}, testInfo) => {
		const { first } = await addOwnPerson(page);
		const wrong = `Kino${runLetters()}`;
		await keepMoment(page, `Mit ${first} im ${wrong} gewesen`);

		await page.setViewportSize(viewport);
		await page.goto('/?compose');
		await appReady(page);
		await field(page).fill(
			`Im Moment von heute mit ${first} steht ${wrong}, richtig ist Theater. Lösch den Moment von heute mit ${first}. In der Notiz zu ${first} steht Cello, richtig ist Geige. Beschreib ${first} als Nachbarin mit Dackel. Das Geschlecht von ${first} ist weiblich.`
		);
		await sortButton(page).click();
		const [change, removal] = [
			row(page, 'journal').filter({ hasText: 'Change a moment' }),
			row(page, 'journal').filter({ hasText: 'Remove a moment' })
		];
		await expect(fieldOf(change, 'text')).toContainText('Theater');
		await expect(removal.getByRole('checkbox')).not.toBeChecked();
		await expect(row(page, 'note').getByTestId('proposal-no-record')).toHaveText(
			`Stella finds no note “Cello” for ${first}`
		);
		await expect(row(page, 'description')).toContainText('Nachbarin mit Dackel');
		await expect(row(page, 'gender')).toContainText('Female');
		await expectFitsWidth(page);
		await proposals(page).screenshot({ path: testInfo.outputPath(`own-${viewport.width}.png`) });

		await fieldOf(change, 'text').locator('[data-value]').click();
		await expect(fieldOf(change, 'text').getByRole('textbox')).toBeVisible();
		await expectFitsWidth(page);
	});
}

const circleRow = (page: Page, title: string) => row(page, 'circle').filter({ hasText: title });

test('an unknown circle is made by the row Create it adds, saved with the join and taken back with it', async ({
	page
}) => {
	const letters = runLetters();
	const julia = `Julia${letters} Frei`;
	await seedHousehold(page, [julia]);
	const unknown = `Turnverein${letters}`;
	await sortOnHome(page, `Julia${letters} ist jetzt im Kreis ${unknown}.`);
	const line = proposals(page).getByTestId('proposal-unknown');
	await expect(line).toContainText(`Stella knows no circle “${unknown}”`);
	await line.getByTestId('create-circle').click();
	await expect(proposals(page).getByTestId('proposal-unknown')).toHaveCount(0);

	const [making, joining] = [
		circleRow(page, 'Create a circle'),
		circleRow(page, 'Add to a circle')
	];
	await expect(fieldOf(making, 'circle')).toContainText(unknown);
	await expect(making.getByRole('checkbox')).toBeChecked();
	await expect(joining.getByRole('checkbox')).toBeChecked();

	// Without the circle the join has nothing to join, and says so.
	await making.getByRole('checkbox').uncheck();
	await expect(joining).toContainText('Create the circle first.');
	await expect(joining.getByRole('checkbox')).toBeDisabled();
	await making.getByRole('checkbox').check();
	await expect(joining).not.toContainText('Create the circle first.');
	await saveAll(page);

	await expect(async () => {
		await page.goto(pageOf(julia));
		await expect(page.getByRole('link', { name: unknown }).first()).toBeVisible({ timeout: 1000 });
	}).toPass();
	await page.goto('/circles');
	await appReady(page);
	await page.getByRole('searchbox', { name: 'Find a circle' }).fill(letters);
	await expect(page.getByTestId('circle-cards').getByRole('listitem')).toHaveCount(1);

	await sortOnHome(page, `Julia${letters} ist jetzt im Kreis ${unknown}.`);
	await expect(circleRow(page, 'Create a circle')).toHaveCount(0);
	await expect(proposals(page).getByTestId('proposal-unknown')).toHaveCount(0);
});

test('undo takes the made circle and the join away together', async ({ page }) => {
	const letters = runLetters();
	const julia = `Julia${letters} Frei`;
	await seedHousehold(page, [julia]);
	const unknown = `Turnverein${letters}`;
	await sortOnHome(page, `Julia${letters} ist jetzt im Kreis ${unknown}.`);
	await proposals(page).getByTestId('create-circle').click();
	await page.getByTestId('proposal-moment').uncheck();
	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText(/^2 items saved$/);

	await saved(page).getByRole('button', { name: 'Undo everything' }).click();
	await expect(saved(page).getByRole('heading')).toHaveText('Everything undone');
	await page.goto('/circles');
	await appReady(page);
	await page.getByRole('searchbox', { name: 'Find a circle' }).fill(letters);
	await expect(page.getByTestId('circle-cards').getByRole('listitem')).toHaveCount(0);
	await page.goto(pageOf(julia));
	await expect(page.getByRole('link', { name: unknown })).toHaveCount(0);
});

test('a circle is made, renamed and given a role by a sentence each, and undo puts all back', async ({
	page,
	context
}) => {
	const letters = runLetters();
	const julia = `Julia${letters} Frei`;
	const choir = `Chor${letters}`;
	await seedHousehold(page, [julia], [], {}, [
		{ name: choir, members: [{ person: julia, role: 'Kasse' }] }
	]);
	const [made, renamed, role] = [
		`Wandern${letters}`,
		`Kirchenchor${letters}`,
		`Leiterin${letters}`
	];
	await sortOnHome(
		page,
		`Leg den Kreis ${made} an. Der Kreis ${choir} heisst jetzt ${renamed}. Julia${letters} ist im Kreis ${choir} jetzt ${role}.`
	);
	await expect(fieldOf(circleRow(page, 'Create a circle'), 'circle')).toContainText(made);
	const renaming = circleRow(page, 'Rename a circle');
	await expect(fieldOf(renaming, 'circle').getByTestId('proposal-previous')).toContainText(choir);
	await expect(fieldOf(renaming, 'circle').locator('[data-value]')).toContainText(renamed);
	const giving = circleRow(page, 'Change a role in a circle');
	await expect(fieldOf(giving, 'role').getByTestId('proposal-previous')).toContainText('Kasse');
	await expect(fieldOf(giving, 'role').locator('[data-value]')).toContainText(role);
	// Only the three circle rows are saved, not the moment.
	await page.getByTestId('proposal-moment').uncheck();
	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText(/^3 items saved$/);

	// A second tab looks, so the saved card and its undo stay on the first.
	const other = await context.newPage();
	const circlesNow = async () => {
		await other.goto('/circles');
		await appReady(other);
		await other.getByRole('searchbox', { name: 'Find a circle' }).fill(letters);
		return other.getByTestId('circle-cards');
	};
	const cards = await circlesNow();
	await expect(cards.getByRole('listitem')).toHaveCount(2);
	await expect(cards).toContainText(made);
	await expect(cards).not.toContainText(choir);
	await cards.getByRole('link', { name: renamed }).click();
	await expect(other.getByRole('heading', { name: `${role} · 1` })).toBeVisible();

	await saved(page).getByRole('button', { name: 'Undo everything' }).click();
	await expect(saved(page).getByRole('heading')).toHaveText('Everything undone');
	const back = await circlesNow();
	await expect(back.getByRole('listitem')).toHaveCount(1);
	await expect(back).not.toContainText(made);
	await expect(back).not.toContainText(renamed);
	await back.getByRole('link', { name: choir }).click();
	await expect(other.getByRole('heading', { name: 'Kasse · 1' })).toBeVisible();
});

test('two people joining one unknown circle wait on one row that makes it', async ({ page }) => {
	const letters = runLetters();
	const [julia, tim] = [`Julia${letters} Frei`, `Tim${letters} Frei`];
	await seedHousehold(page, [julia, tim]);
	const unknown = `Turnverein${letters}`;
	await sortOnHome(
		page,
		`Julia${letters} ist jetzt im Kreis ${unknown}. Tim${letters} ist jetzt im Kreis ${unknown}.`
	);
	await expect(proposals(page).getByTestId('create-circle')).toHaveCount(2);
	await proposals(page).getByTestId('create-circle').first().click();
	await expect(proposals(page).getByTestId('proposal-unknown')).toHaveCount(0);
	await expect(circleRow(page, 'Create a circle')).toHaveCount(1);
	await expect(circleRow(page, 'Add to a circle')).toHaveCount(2);
	await page.getByTestId('proposal-moment').uncheck();
	await primary(page).click();
	await expect(saved(page).getByRole('heading')).toHaveText(/^3 items saved$/);
});

for (const viewport of [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
]) {
	test(`circle rows fit at ${viewport.width} px, their name open`, async ({ page }, testInfo) => {
		const letters = runLetters();
		const julia = `Julia${letters} Frei`;
		const choir = `Chor${letters}`;
		await seedHousehold(page, [julia], [], {}, [
			{ name: choir, members: [{ person: julia, role: 'Kasse' }] }
		]);
		await page.setViewportSize(viewport);
		await page.goto('/?compose');
		await appReady(page);
		await field(page).fill(
			`Leg den Kreis Wandern${letters} an. Der Kreis ${choir} heisst jetzt Kirchenchor${letters}. Julia${letters} ist im Kreis ${choir} jetzt Leiterin${letters}. Julia${letters} ist jetzt im Kreis Turnverein${letters}.`
		);
		await sortButton(page).click();
		await expect(circleRow(page, 'Create a circle')).toBeVisible();
		await expect(circleRow(page, 'Rename a circle')).toBeVisible();
		await expect(circleRow(page, 'Change a role in a circle')).toBeVisible();
		await proposals(page).getByTestId('proposal-unknown').scrollIntoViewIfNeeded();
		await expectFitsWidth(page);
		await page.screenshot({ path: testInfo.outputPath(`create-it-${viewport.width}.png`) });
		await proposals(page).getByTestId('create-circle').click();
		await expect(circleRow(page, 'Create a circle')).toHaveCount(2);
		await expectFitsWidth(page);
		await proposals(page).screenshot({
			path: testInfo.outputPath(`circles-${viewport.width}.png`)
		});
		await fieldOf(circleRow(page, 'Rename a circle'), 'circle').locator('[data-value]').click();
		await expect(
			fieldOf(circleRow(page, 'Rename a circle'), 'circle').getByRole('textbox')
		).toBeVisible();
		await expectFitsWidth(page);
	});
}
