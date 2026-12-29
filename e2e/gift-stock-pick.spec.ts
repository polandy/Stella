import { expect, FIXED_NOW, test, type Locator, type Page } from './test';
import { appReady, recordAction, releaseSelfClaim, sayIAm, serverToday, signIn } from './app';
import { personIdOf, seedHousehold } from './seed';
import { DEMO_ADMIN_PASSWORD, DEMO_MEMBER_EMAIL } from '../src/lib/server/db/demo-constants';

test.use({ shiftedDate: false });

// *From the stock…* on a person's card and *Coming up* on *Assign…* (docs/dev/02 §2.25.17). The stock is
// the household's, so other specs' items stand beside the run's own: assertions name the run's titles.

const DESKTOP = { width: 1280, height: 800 } as const;

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** People seeded with a birthday today: left in place they would lead Home and the record sheet of later specs. */
let bornToday: string[] = [];

test.afterEach(async ({ page }) => {
	for (const name of bornToday) {
		await openPerson(page, name);
		await recordAction(page, 'Archive');
		await page.getByRole('button', { name: 'Archive this person' }).click();
		await expect(page.getByTestId('archived-marker')).toBeVisible();
	}
	bornToday = [];
});

async function addToStock(page: Page, title: string, ageFrom?: number, count = 1): Promise<void> {
	await page.goto('/gifts/stock?add');
	await appReady(page);
	const sheet = page.getByTestId('stock-sheet');
	await sheet.getByTestId('stock-title').fill(title);
	await sheet.getByTestId('stock-count').fill(String(count));
	if (ageFrom !== undefined) {
		await sheet.getByTestId('stock-more').click();
		await sheet.getByTestId('stock-age-from').fill(String(ageFrom));
	}
	await sheet.getByTestId('stock-save').click();
	await expect(sheet).toBeHidden();
}

async function openPerson(page: Page, name: string): Promise<Locator> {
	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);
	return page.locator('#section-gifts');
}

/** The picker's row of one item, whichever of its two lists holds it. */
const rowOf = (card: Locator, title: string) =>
	card.getByTestId('stock-pick').locator('li').filter({ hasText: title });

async function pickFromMenu(card: Locator): Promise<void> {
	await card.getByRole('button', { name: 'More for gifts' }).click();
	await card.page().getByRole('menuitem', { name: 'From the stock…' }).click();
	await expect(card.getByTestId('stock-pick')).toBeVisible();
}

test('the quiet line opens the picker; assigning from it puts the present under Ready to give', async ({
	page
}, testInfo) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await page.setViewportSize(DESKTOP);
	await signIn(page);
	const today = await serverToday(page);
	const letters = runLetters();
	const mia = `Aaa Pick${letters}`;
	const book = `Picture book ${letters}`;
	const grown = `Whisky ${letters}`;
	bornToday = [mia];
	await seedHousehold(page, [mia], [], {}, [], [], [], {
		[mia]: `${Number(today.slice(0, 4)) - 7}${today.slice(4)}`
	});
	await addToStock(page, book);
	await addToStock(page, grown, 99);

	// An idea, so the card has its tabs; the line stands under it.
	const card = await openPerson(page, mia);
	await card.getByRole('button', { name: 'Idea', exact: true }).click();
	await card.getByLabel('What?').fill(`Kite ${letters}`);
	await card.getByRole('button', { name: 'Save' }).click();
	const line = card.getByTestId('stock-line');
	await expect(line).toContainText(/\d+ presents? in the stock/);
	await line.getByRole('button', { name: 'Pick one for the birthday' }).click();

	await expect(rowOf(card, book)).toContainText('1 free · any age');
	await expect(rowOf(card, grown)).toContainText('99+ · outside the ages');
	await card.screenshot({ path: testInfo.outputPath('picker.png') });

	await rowOf(card, book).getByRole('button', { name: 'Assign…' }).click();
	const sheet = page.getByTestId('stock-assign-sheet');
	await expect(sheet.getByTestId('person-search-chip')).toContainText(mia);
	await expect(
		sheet.getByTestId('stock-assign-occasions').getByRole('button', { name: /^Birthday · / })
	).toHaveAttribute('aria-pressed', 'true');
	await expect(sheet.getByTestId('stock-assign-coming')).toHaveCount(0);
	await sheet.getByTestId('stock-assign-save').click();
	await expect(sheet).toBeHidden();

	await expect(card.getByTestId('stock-pick')).toHaveCount(0);
	await expect(card.getByTestId('gift-ready').locator('li', { hasText: book })).toContainText(
		'from the stock'
	);

	// The one piece is taken: no row for it, and no *Already has one* for a box with none free.
	await pickFromMenu(card);
	await expect(rowOf(card, grown)).toHaveCount(1);
	await expect(rowOf(card, book)).toHaveCount(0);
	await expect(card.getByTestId('stock-pick-held')).toHaveCount(0);
	await card.getByTestId('stock-pick').getByRole('button', { name: 'Close' }).click();
	await expect(card.getByTestId('stock-pick')).toHaveCount(0);
});

test('no birthday, no line: the menu still opens the picker on an empty card, and Assign… offers who is coming up', async ({
	page
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await page.setViewportSize(DESKTOP);
	await signIn(page);
	const today = await serverToday(page);
	const letters = runLetters();
	const lea = `Lea Pick${letters}`;
	const noah = `Aaa Noah${letters}`;
	const title = `Puzzle ${letters}`;
	const mira = `Aaa Mira${letters} ${'Longname'.repeat(3)}`;
	const born = `${Number(today.slice(0, 4)) - 5}${today.slice(4)}`;
	const dora = `Aaa Dora${letters}`;
	bornToday = [noah, mira, dora];
	await seedHousehold(page, [lea, noah, mira, dora], [], {}, [], [], [dora], {
		[noah]: born,
		[mira]: born,
		[dora]: born
	});
	await addToStock(page, title, undefined, 3);

	const card = await openPerson(page, lea);
	await expect(card.getByTestId('stock-line')).toHaveCount(0);
	await pickFromMenu(card);
	await rowOf(card, title).getByRole('button', { name: 'Assign…' }).click();
	const sheet = page.getByTestId('stock-assign-sheet');
	await expect(sheet.getByRole('button', { name: 'Now', exact: true })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await sheet.getByRole('button', { name: 'Cancel' }).click();

	// On a phone, where a second chip wraps: the ticked row must not move from under the finger.
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/gifts/stock');
	await appReady(page);
	await page
		.getByTestId('stock-item')
		.filter({ hasText: title })
		.getByTestId('stock-item-assign')
		.click();
	const rows = sheet.getByTestId('stock-assign-coming').locator('li');
	const coming = rows.filter({ hasText: noah });
	await expect(coming).toContainText('turns 5');
	// Born the same day as the two listed, and left out for having died.
	await expect(rows.filter({ hasText: dora })).toHaveCount(0);
	await rows.filter({ hasText: mira }).getByRole('checkbox').check();
	await coming.scrollIntoViewIfNeeded();
	const before = (await coming.boundingBox())!.y;
	await coming.getByRole('checkbox').check();
	await expect(sheet.getByTestId('person-search-chip')).toHaveCount(2);
	await expect.poll(async () => Math.abs((await coming.boundingBox())!.y - before)).toBeLessThan(1);
	await sheet.getByTestId('stock-assign-save').click();
	await expect(sheet).toBeHidden();
	await expect(
		page.getByTestId('stock-item').filter({ hasText: title }).getByTestId('stock-piece')
	).toHaveCount(2);
});

test('a present kept from a member shows in no list or name on their own card', async ({
	page,
	browser
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await page.setViewportSize(DESKTOP);
	await signIn(page);
	const letters = runLetters();
	const name = `Hanna Pick${letters}`;
	const title = `Candle ${letters}`;
	await seedHousehold(page, [name]);
	await addToStock(page, title);

	const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
	const nina = await context.newPage();
	try {
		await nina.goto('/login');
		await nina.getByLabel('Email').fill(DEMO_MEMBER_EMAIL);
		await nina.getByLabel('Password').fill(DEMO_ADMIN_PASSWORD);
		await nina.getByRole('button', { name: 'Sign in', exact: true }).click();
		await expect(nina.getByRole('heading', { name: 'What happened?' })).toBeVisible();
		await appReady(nina);
		await sayIAm(nina, name);

		const hers = await openPerson(nina, name);
		await pickFromMenu(hers);
		await expect(rowOf(hers, title)).toHaveCount(1);

		const card = await openPerson(page, name);
		await pickFromMenu(card);
		await rowOf(card, title).getByRole('button', { name: 'Assign…' }).click();
		const sheet = page.getByTestId('stock-assign-sheet');
		await sheet.getByTestId('stock-assign-save').click();
		await expect(sheet).toBeHidden();
		// The author sees it went to them.
		await expect(card.getByTestId('gift-ready')).toContainText(title);
		// The card was empty when the picker opened; it closes all the same.
		await expect(card.getByTestId('stock-pick')).toHaveCount(0);

		const after = await openPerson(nina, name);
		await pickFromMenu(after);
		await expect(rowOf(after, title)).toHaveCount(0);
		await expect(after).not.toContainText(title);
	} finally {
		await releaseSelfClaim(nina);
		await context.close();
	}
});
