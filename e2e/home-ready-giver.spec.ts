import { expect, FIXED_NOW, test, type Page } from './test';
import { appReady, openEverythingAhead, serverToday, signIn } from './app';
import { LINK, personIdOf, seedHousehold } from './seed';
import { expectFitsWidth } from './width';
import { UNDO_WINDOW_MS } from '../src/lib/undo/pending-removals';

const SIZES = [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
];

// Home's *Ready* line and who gives the gift (docs/dev/02 §2.25.9).

test.use({ shiftedDate: false });

// Home's *Ready:* names what the household bought, never what another giver handed over (docs/dev/02 §2.25.9).

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** Lets the held answer go once its undo window has closed, and waits for it to arrive. */
async function commitHeld(page: Page): Promise<void> {
	const committed = page.waitForResponse(
		(response) =>
			response.request().method() === 'POST' && response.url().includes('markGiftBought')
	);
	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	await committed;
}

test('a gift an outside giver handed over stays off Home’s Ready line', async ({ page }) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const today = await serverToday(page);
	// Today, ahead of every other spec's dates: Home's list keeps only the soonest few.
	const birthday = today;
	const letters = runLetters();
	const name = `Ludmilla Bereit${letters}`;
	const aunt = `Gerda Bereit${letters}`;
	const outside = `Aunt gift ${letters}`;
	const own = `Own gift ${letters}`;
	await seedHousehold(
		page,
		[name, aunt],
		[{ from: name, to: aunt, type: LINK.siblingOf }],
		{},
		[],
		[],
		[],
		{ [name]: `1980${birthday.slice(4)}` },
		{},
		{},
		{ [name]: [{ title: outside }, { title: own }] }
	);
	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);
	const card = page.locator('#section-gifts');
	const row = (title: string) => card.getByTestId('gift-ideas').locator('li', { hasText: title });

	const outsideRow = row(outside);
	await outsideRow.getByTestId('gift-assign-open').click();
	const assign = outsideRow.getByTestId('gift-assign');
	const giver = assign.getByTestId('gift-giver');
	await giver.getByRole('combobox').fill(aunt);
	await giver.getByRole('option').filter({ hasText: aunt }).first().click();
	await assign.getByRole('button', { name: 'Assign', exact: true }).click();
	await expect(outsideRow.getByTestId('gift-giver-line')).toHaveText(`${aunt} is giving it`);

	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
	// Done by the other giver, then Bought by the household.
	await outsideRow.getByTestId('gift-bought').click();
	await expect(page.getByTestId('toast-undo')).toContainText(`“${outside}” done`);
	await commitHeld(page);
	const ownRow = row(own);
	await ownRow.getByTestId('gift-buy-open').click();
	await ownRow.getByTestId('gift-buy-save').click();
	await expect(page.getByTestId('toast-undo')).toContainText(`“${own}” bought`);
	await commitHeld(page);
	await page.clock.resume();
	await expect(card.getByTestId('gift-tally')).toHaveText('2 done · 0 assigned · 0 free');

	await page.goto('/');
	await openEverythingAhead(page);
	const line = page
		.getByTestId('coming-up')
		.locator('li', { hasText: name })
		.getByTestId('coming-up-ready');
	await expect(line).toHaveText(`Ready: ${own}`);
	for (const size of SIZES) {
		await page.setViewportSize(size);
		await expect(line).toBeVisible();
		await expectFitsWidth(page);
	}
});
