import { expect, FIXED_NOW, test, type Locator, type Page } from './test';
import {
	appReady,
	isoDaysAfter,
	recordAction,
	releaseSelfClaim,
	sayIAm,
	serverToday,
	signIn,
	signInAsNina
} from './app';
import { personIdOf, seedHousehold } from './seed';
import { expectFitsWidth } from './width';

test.use({ shiftedDate: false });

// *Who could this suit?* on a stock item and *Ask the assistant* on a person's card (docs/dev/02 §2.28.18),
// against the scripted stand-in, which suggests the first three it is offered.

const PHONE = { width: 390, height: 844 } as const;
const isAsk = (url: string) => url.endsWith('/gifts/stock?/suggest');

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** People with a birthday tomorrow: left in place they would lead Home for later specs. */
let bornTomorrow: string[] = [];

test.afterEach(async ({ page }) => {
	for (const name of bornTomorrow) {
		await page.goto(`/contacts/${personIdOf(name)}`);
		await appReady(page);
		await recordAction(page, 'Archive');
		await page.getByRole('button', { name: 'Archive this person' }).click();
		await expect(page.getByTestId('archived-marker')).toBeVisible();
	}
	bornTomorrow = [];
});

/** Signed in on a phone, with somebody whose birthday is tomorrow, so they lead every shortlist. */
async function withBirthdayTomorrow(page: Page, letters: string): Promise<string> {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await page.setViewportSize(PHONE);
	await signIn(page);
	const tomorrow = isoDaysAfter(await serverToday(page), 1);
	const name = `Aaa Suggest${letters}`;
	bornTomorrow = [name];
	await seedHousehold(page, [name], [], {}, [], [], [], {
		[name]: `${Number(tomorrow.slice(0, 4)) - 7}${tomorrow.slice(4)}`
	});
	return name;
}

async function addToStock(page: Page, title: string): Promise<void> {
	await page.goto('/gifts/stock?add');
	await appReady(page);
	const sheet = page.getByTestId('stock-sheet');
	await sheet.getByTestId('stock-title').fill(title);
	await sheet.getByTestId('stock-save').click();
	await expect(sheet).toBeHidden();
}

const cardOf = (page: Page, title: string) =>
	page.getByTestId('stock-item').filter({ hasText: title });
const suggestionFor = (scope: Locator, name: string) =>
	scope.getByTestId('stock-suggestion').filter({ hasText: name });

async function openPicker(page: Page, name: string): Promise<Locator> {
	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);
	const card = page.locator('#section-gifts');
	await card.getByRole('button', { name: 'More for gifts' }).click();
	await page.getByRole('menuitem', { name: 'From the stock…' }).click();
	const picker = card.getByTestId('stock-pick');
	await expect(picker).toBeVisible();
	return picker;
}

test('an item’s suggestion opens Assign… with the person, and only that writes', async ({
	page
}) => {
	const letters = runLetters();
	const name = await withBirthdayTomorrow(page, letters);
	const title = `Kite ${letters}`;
	await addToStock(page, title);

	await cardOf(page, title).getByTestId('stock-item-suggest').click();
	const sheet = page.getByTestId('stock-suggest-sheet');
	await expect(sheet).toContainText(`${title} · 1 free`);
	await expect(sheet.getByTestId('stock-suggest-near').locator('li').first()).toContainText(name);
	const suggestion = suggestionFor(sheet, name);
	await expect(suggestion).toContainText('Birthday · ');
	await expect(suggestion).toContainText('Could suit Aaa.');
	await expectFitsWidth(page);

	await suggestion.getByRole('button', { name: 'Assign…' }).click();
	const assign = page.getByTestId('stock-assign-sheet');
	await expect(assign.getByTestId('person-search-chip')).toContainText(name);
	await expect(assign.getByRole('button', { name: /^Birthday · / })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	// Stepping back leaves the suggestions, and nothing was written.
	await assign.getByRole('button', { name: 'Cancel' }).click();
	await expect(assign).toBeHidden();
	await expect(suggestion).toBeVisible();
	await expect(cardOf(page, title).getByTestId('stock-piece')).toHaveCount(0);

	await suggestion.getByRole('button', { name: 'Assign…' }).click();
	await assign.getByTestId('stock-assign-save').click();
	await expect(assign).toBeHidden();
	await expect(sheet).toBeHidden();
	await expect(cardOf(page, title).getByTestId('stock-piece')).toContainText(name);
	// Nothing is free any more, so there is nobody to look for.
	await expect(cardOf(page, title).getByTestId('stock-item-suggest')).toHaveCount(0);
});

test('on a person’s card the model is asked only on a tap, and its suggestion is assigned', async ({
	page
}) => {
	const letters = runLetters();
	const name = await withBirthdayTomorrow(page, letters);
	const title = `Puzzle ${letters}`;
	await addToStock(page, title);
	let asked = 0;
	page.on('request', (request) => {
		if (isAsk(request.url())) asked += 1;
	});

	const picker = await openPicker(page, name);
	const section = picker.getByTestId('stock-suggestions');
	await expect(section).toContainText('Nothing is saved until you assign.');
	expect(asked).toBe(0);
	await section.getByTestId('stock-suggest-ask').click();
	const first = section.getByTestId('stock-suggestion').first();
	await expect(first).toContainText('Could suit Aaa.');
	await expect(section.getByRole('heading')).toBeFocused();
	expect(asked).toBe(1);
	await expectFitsWidth(page);

	await first.getByRole('button', { name: 'Assign…' }).click();
	const assign = page.getByTestId('stock-assign-sheet');
	await expect(assign.getByTestId('person-search-chip')).toContainText(name);
	await assign.getByTestId('stock-assign-save').click();
	await expect(assign).toBeHidden();
	await expect(picker).toHaveCount(0);
	await expect(page.getByTestId('gift-ready')).toContainText('from the stock');
});

test('a slow or unreadable model says so, and the shortlist still assigns', async ({ page }) => {
	const letters = runLetters();
	const name = await withBirthdayTomorrow(page, letters);
	const sheet = page.getByTestId('stock-suggest-sheet');
	for (const [cue, said] of [
		['[demo: too slow]', 'The assistant took too long to answer.'],
		['[demo: nonsense]', 'The assistant’s answer couldn’t be read. Try again.']
	] as const) {
		const title = `Drum ${letters} ${cue}`;
		await addToStock(page, title);
		await cardOf(page, title).getByTestId('stock-item-suggest').click();
		await expect(sheet.getByRole('alert')).toHaveText(said);
		await expect(sheet.getByTestId('stock-suggest-ask')).toHaveText('Try again');
		const near = sheet.getByTestId('stock-suggest-near').locator('li').filter({ hasText: name });
		await near.getByRole('button', { name: 'Assign…' }).click();
		await expect(
			page.getByTestId('stock-assign-sheet').getByTestId('person-search-chip')
		).toContainText(name);
		await page.getByTestId('stock-assign-save').click();
		await expect(sheet).toBeHidden();
		await expect(cardOf(page, title).getByTestId('stock-piece')).toContainText(name);
	}
});

test('waiting counts the seconds without moving anything, and can be cancelled or closed', async ({
	page
}) => {
	const letters = runLetters();
	await withBirthdayTomorrow(page, letters);
	const title = `Lamp ${letters}`;
	await addToStock(page, title);
	// Held in the browser, so the wait lasts exactly as long as the test wants.
	await page.route(
		(url) => isAsk(url.href),
		() => {}
	);
	const sheet = page.getByTestId('stock-suggest-sheet');
	const section = sheet.getByTestId('stock-suggestions');
	const note = sheet.getByTestId('stock-suggest-note');
	const button = sheet.getByTestId('stock-suggest-ask');
	const box = async () => [await sheet.boundingBox(), await section.boundingBox()];

	await cardOf(page, title).getByTestId('stock-item-suggest').click();
	await expect(note).toHaveText('The assistant is reading…');
	const atRest = await box();
	await page.clock.runFor(7_000);
	await expect(note).toHaveText('Still reading · 7 s. A local model can take up to a minute.');
	expect(await box()).toEqual(atRest);

	const cancelled = page.waitForEvent('requestfailed', (request) => isAsk(request.url()));
	await button.click();
	await cancelled;
	await expect(button).toHaveText('Ask the assistant');
	await expect(button).toBeFocused();
	await expect(note).toHaveCount(0);
	expect(await box()).toEqual(atRest);

	const again = page.waitForRequest((request) => isAsk(request.url()));
	await button.click();
	await again;
	const dropped = page.waitForEvent('requestfailed', (request) => isAsk(request.url()));
	await sheet.getByRole('button', { name: 'Close' }).click();
	await dropped;
	await expect(sheet).toHaveCount(0);
});

test('without a connection the buttons say what they need', async ({ page, context }) => {
	const letters = runLetters();
	const name = await withBirthdayTomorrow(page, letters);
	const title = `Globe ${letters}`;
	await addToStock(page, title);
	const open = cardOf(page, title).getByTestId('stock-item-suggest');
	await expect(open).toHaveText('Who could this suit?');
	await context.setOffline(true);
	await expect(open).toHaveText('Needs a connection');
	await expect(open).toBeDisabled();
	await context.setOffline(false);
	await expect(open).toBeEnabled();

	const ask = (await openPicker(page, name)).getByTestId('stock-suggest-ask');
	await context.setOffline(true);
	await expect(ask).toHaveText('Needs a connection');
	await expect(ask).toBeDisabled();
	await context.setOffline(false);
	await expect(ask).toHaveText('Ask the assistant');
	await expect(ask).toBeEnabled();

	// Starting to wait moves nothing on the page either.
	await page.route(
		(url) => isAsk(url.href),
		() => {}
	);
	const section = page.getByTestId('stock-suggestions');
	const atRest = await section.evaluate((el) => el.clientHeight);
	await ask.click();
	await expect(section.getByTestId('stock-suggest-note')).toHaveText('The assistant is reading…');
	expect(await section.evaluate((el) => el.clientHeight)).toBe(atRest);
});

test('a member’s own card offers no assistant, and they are nobody’s suggestion', async ({
	page
}) => {
	const letters = runLetters();
	const name = await withBirthdayTomorrow(page, letters);
	const title = `Scarf ${letters}`;
	await addToStock(page, title);
	try {
		await sayIAm(page, name);
		const picker = await openPicker(page, name);
		await expect(picker.locator('li').filter({ hasText: title })).toHaveCount(1);
		await expect(picker.getByTestId('stock-suggestions')).toHaveCount(0);

		await page.goto('/gifts/stock');
		await appReady(page);
		await cardOf(page, title).getByTestId('stock-item-suggest').click();
		const sheet = page.getByTestId('stock-suggest-sheet');
		await expect(sheet.getByTestId('stock-suggest-ask')).toHaveCount(0);
		await expect(sheet).not.toContainText(name);
	} finally {
		await releaseSelfClaim(page);
	}
});

test('a private person is suggested to their author alone, a shared one to both members', async ({
	page,
	browser
}) => {
	const letters = runLetters();
	const shared = await withBirthdayTomorrow(page, letters);
	const secret = `Aaa Secret${letters}`;
	const tomorrow = isoDaysAfter(await serverToday(page), 1);
	const born = `${Number(tomorrow.slice(0, 4)) - 9}${tomorrow.slice(4)}`;
	bornTomorrow.push(secret);
	const none = {};
	await seedHousehold(
		page,
		[secret],
		[],
		none,
		[],
		[],
		[],
		{ [secret]: born },
		none,
		none,
		none,
		none,
		[secret]
	);
	const title = `Parcel ${letters}`;
	await addToStock(page, title);
	const suggested = async (as: Page): Promise<Locator> => {
		await as.goto('/gifts/stock');
		await appReady(as);
		await cardOf(as, title).getByTestId('stock-item-suggest').click();
		const sheet = as.getByTestId('stock-suggest-sheet');
		await expect(suggestionFor(sheet, shared)).toHaveCount(1);
		return sheet;
	};
	// The author gets both, so the other member's gap means something.
	await expect(suggestionFor(await suggested(page), secret)).toHaveCount(1);
	await page.getByTestId('stock-suggest-sheet').getByRole('button', { name: 'Close' }).click();
	const nina = await signInAsNina(browser);
	try {
		await expect(await suggested(nina)).not.toContainText(secret);
	} finally {
		await nina.context().close();
	}
});
