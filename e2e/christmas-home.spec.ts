import { CHRISTMAS_NOW, expect, test, type Page } from './test';
import { appReady, openEverythingAhead, serverToday, signIn } from './app';
import { expectFitsWidth } from './width';
import { UNDO_WINDOW_MS } from '../src/lib/undo/pending-removals';

// Runs on the server that starts on 15 December (docs/dev/08 §8.4.2): Home names Christmas from fourteen days before its eve (docs/dev/02 §2.25.5).
test.use({ shiftedDate: false });

const SIZES = [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
];

/** Lets the held answers go once their undo window has closed, and waits for all `count` to arrive. */
async function commitHeld(page: Page, count: number): Promise<void> {
	let arrived = 0;
	const all = new Promise<void>((resolve) => {
		page.on('response', (response) => {
			const bought =
				response.request().method() === 'POST' && response.url().includes('markGiftBought');
			if (bought && ++arrived === count) resolve();
		});
	});
	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	await all;
}

test('Home shows the Christmas row with its gift state, opens the occasion list, and reads ready once bought', async ({
	page,
	clockStart
}) => {
	// The project's own start, so the browser's clock cannot differ from the server's.
	expect(clockStart).toBe(CHRISTMAS_NOW);
	await page.clock.install({ time: new Date(clockStart) });
	await signIn(page);
	expect(await serverToday(page)).toBe(CHRISTMAS_NOW.slice(0, 10));
	// In the *This week* card first, with the state of the list: the demo's one person is still to buy.
	await page.goto('/');
	await appReady(page);
	const inWeek = page.getByTestId('this-week').getByRole('link', { name: /^Christmas/ });
	await expect(inWeek).toContainText('Christmas · Sat 24 Dec');
	await expect(inWeek).toContainText('0 of 1 gift ready · 1 still to buy');
	await expect(inWeek).toContainText('1 to buy');
	// Then its copy under everything ahead.
	await openEverythingAhead(page);
	const christmas = page.getByTestId('ahead-christmas').getByRole('link');
	await expect(christmas).toContainText('Christmas · Sat 24 Dec');
	await expect(christmas).toContainText('0 of 1 gift ready · 1 still to buy');
	await expect(christmas).toContainText('1 to buy');
	for (const size of SIZES) {
		await page.setViewportSize(size);
		await expect(christmas).toBeVisible();
		await expectFitsWidth(page);
	}

	// A tap opens the list by occasion; the open ideas are bought there.
	await christmas.click();
	await expect(page).toHaveURL(/\/gifts\?view=occasion$/);
	await appReady(page);
	const people = page.getByTestId('gift-christmas-person');
	await expect(people).toHaveCount(1);
	await people.getByRole('button', { name: /^Gifts for / }).click();
	const lines = people.getByTestId('gift-christmas-gift');
	const bought = lines.getByRole('button', { name: 'Bought' });
	const open = await bought.count();
	expect(open).toBeGreaterThan(0);
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
	// Each tap takes its line off the open ones.
	for (let left = open; left > 0; left--) {
		await bought.first().click();
		await expect(bought).toHaveCount(left - 1);
	}
	await commitHeld(page, open);
	await page.clock.resume();
	await expect(people.getByTestId('gift-christmas-chip')).toHaveText('Ready');

	await page.goto('/');
	await openEverythingAhead(page);
	await expect(christmas).toContainText('1 of 1 gift ready');
	await expect(christmas).not.toContainText('still to buy');
	await expect(christmas).toContainText('Ready');
});
