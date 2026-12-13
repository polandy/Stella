import { expect, test, type Locator, type Page } from './test';
import { appReady, serverToday, signIn } from './app';
import { LINK, personIdOf, seedHousehold } from './seed';
import { UNDO_WINDOW_MS } from '../src/lib/undo/pending-removals';

// The rest of the card (docs/dev/02 §2.25.2, §2.25.3, §2.25.9, §2.25.13): the occasion as default day, *Received from*, the giver in the hint, *For someone else…* (D22).

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

const giftsCard = (page: Page) => page.locator('#section-gifts');
const rowOf = (card: Locator, title: string) => card.locator('li', { hasText: title });

async function pickPerson(scope: Locator, name: string): Promise<void> {
	const field = scope.getByTestId('gift-giver');
	await field.getByRole('combobox').fill(name);
	await field.getByRole('option').filter({ hasText: name }).first().click();
}

test('a gift an aunt gave starts on its passed occasion, the story says from whom, and the hint names her', async ({
	page
}, testInfo) => {
	await signIn(page);
	const today = await serverToday(page);
	// Last year's Christmas Eve has always passed.
	const christmas = `${Number(today.slice(0, 4)) - 1}-12-24`;
	const letters = runLetters();
	const name = `Hilde Rest${letters}`;
	const aunt = `Sandra Rest${letters}`;
	const teapot = `Teapot ${letters}`;
	await seedHousehold(
		page,
		[name, aunt],
		[{ from: name, to: aunt, type: LINK.siblingOf }],
		{},
		[],
		[],
		[],
		{},
		{},
		{},
		{ [name]: [{ title: teapot, when: { kind: 'on_date', on: christmas } }] }
	);
	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);
	const card = giftsCard(page);
	const row = rowOf(card, teapot);

	await row.getByTestId('gift-assign-open').click();
	const assign = row.getByTestId('gift-assign');
	await pickPerson(assign, aunt);
	await assign.getByRole('button', { name: 'Assign', exact: true }).click();
	await expect(row.getByTestId('gift-giver-line')).toHaveText(`${aunt} is giving it`);

	// *Mark as given* starts on the passed Christmas Eve, with Christmas chosen.
	await row.getByRole('button', { name: 'Mark as given…' }).click();
	const give = row.getByTestId('mark-given');
	await expect(give.locator('input[type="hidden"][name="givenOn"]')).toHaveValue(christmas);
	await expect(give.getByRole('radio', { name: 'Christmas' })).toBeChecked();
	await give.screenshot({ path: testInfo.outputPath('given-on-occasion.png') });
	await give.getByRole('button', { name: 'Mark as given', exact: true }).click();
	await expect(card.getByRole('tab', { name: /^Given/, selected: true })).toBeVisible();

	// The story reads *Received from Sandra*, not *Given*.
	const story = page.locator('#section-story [data-story-item]', { hasText: teapot });
	await expect(story).toHaveCount(1);
	await expect(story).toContainText(`Received from ${aunt}`);
	await expect(story).toContainText('Christmas');
	await story.screenshot({ path: testInfo.outputPath('story-received-from.png') });

	// A new idea like it says who gave the first one.
	await card.getByRole('button', { name: 'Idea', exact: true }).click();
	const form = card.getByTestId('gift-form');
	await form.getByLabel('What?').fill('teapot');
	await expect(form.getByTestId('gift-twice')).toContainText(
		`Already given: “${teapot}” on 24 December ${christmas.slice(0, 4)} (Christmas), from ${aunt}.`
	);
	await form.screenshot({ path: testInfo.outputPath('already-given-from.png') });
});

test('*Mark as given* on a gift nobody is named for starts today, with no occasion', async ({
	page
}) => {
	await signIn(page);
	const today = await serverToday(page);
	const christmas = `${Number(today.slice(0, 4)) - 1}-12-24`;
	const letters = runLetters();
	const name = `Ruth Rest${letters}`;
	const kite = `Kite ${letters}`;
	await seedHousehold(
		page,
		[name],
		[],
		{},
		[],
		[],
		[],
		{},
		{},
		{},
		{
			[name]: [{ title: kite, when: { kind: 'on_date', on: christmas } }]
		}
	);
	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);
	const row = rowOf(giftsCard(page), kite);
	await row.getByRole('button', { name: 'Mark as given…' }).click();
	const give = row.getByTestId('mark-given');
	await expect(give.locator('input[type="hidden"][name="givenOn"]')).toHaveValue(today);
	await expect(give.getByRole('radio', { name: 'Christmas' })).not.toBeChecked();
});

test('a bought gift goes to someone else, still bought and in its place (D22)', async ({
	page
}, testInfo) => {
	await signIn(page);
	const letters = runLetters();
	const name = `Hilde Weiter${letters}`;
	const nephew = `Tomy Weiter${letters}`;
	const scarf = `Scarf ${letters}`;
	await seedHousehold(
		page,
		[name, nephew],
		[{ from: name, to: nephew, type: LINK.siblingOf }],
		{},
		[],
		[],
		[],
		{},
		{},
		{},
		{ [name]: [{ title: scarf }] }
	);
	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);
	const card = giftsCard(page);

	// Bought, and kept in the attic.
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
	await rowOf(card, scarf).getByTestId('gift-buy-open').click();
	const sheet = rowOf(card, scarf).getByTestId('gift-buy');
	await sheet.getByLabel('Where is it kept? (optional)').fill(`Attic ${letters}`);
	const committed = page.waitForResponse(
		(response) =>
			response.request().method() === 'POST' && response.url().includes('markGiftBought')
	);
	await sheet.getByTestId('gift-buy-save').click();
	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	await committed;
	await page.clock.resume();

	// *For someone else…* on the bought row, to her brother.
	const row = rowOf(card, scarf);
	await row.getByTestId('gift-move-open').click();
	const move = row.getByTestId('gift-move');
	await expect(move).toContainText(`Who gets “${scarf}” instead?`);
	await pickPerson(move, nephew);
	await move.screenshot({ path: testInfo.outputPath('move-to-someone-else.png') });
	await move.getByRole('button', { name: 'Pass on', exact: true }).click();
	await expect(rowOf(card, scarf)).toHaveCount(0);

	// On his card: still bought, still in the attic.
	await page.goto(`/contacts/${personIdOf(nephew)}`);
	await appReady(page);
	const moved = rowOf(giftsCard(page), scarf);
	await expect(moved.getByTestId('gift-not-bought')).toHaveText('Not bought yet');
	await expect(moved.getByTestId('gift-stored-at')).toContainText(`Attic ${letters}`);
});
