import { expect, FIXED_NOW, test, type Page } from './test';
import { appReady, openEverythingAhead, serverToday, signIn } from './app';
import { personIdOf, seedHousehold } from './seed';
import { expectFitsWidth, FITTED_SIZES } from './width';
import { UNDO_WINDOW_MS } from '../src/lib/undo/pending-removals';

test.use({ shiftedDate: false });

// The birthday lives in the profile alone (docs/dev/02 §2.13.2, ADR-152): muted from Home, it reads muted on the person's profile line, comes back with Show again and goes with Remove.

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** Lets a held write go once its undo window has closed, and waits for it to arrive. */
async function commit(page: Page, action: string): Promise<void> {
	const sent = page.waitForResponse(
		(response) => response.request().method() === 'POST' && response.url().includes(action)
	);
	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	await sent;
}

test('the profile birthday mutes from Home, shows again and is removed from the dates editor', async ({
	page
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const today = await serverToday(page);
	const letters = runLetters();
	const ida = `Ida Geburtstag${letters}`;
	const neighbour = `Nils Nachbar${letters}`;
	await seedHousehold(page, [ida, neighbour], [], {}, [], [], [], {
		[ida]: `1990${today.slice(4)}`,
		[neighbour]: `1991${today.slice(4)}`
	});

	const entry = (name: string) => page.getByTestId('coming-up').locator('li', { hasText: name });
	const openHome = async () => {
		await page.goto('/');
		await openEverythingAhead(page);
		await expect(entry(neighbour)).toHaveCount(1);
	};

	// Muted from Home: the switch is on the person, so the entry stays away.
	await openHome();
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
	await entry(ida)
		.getByRole('button', { name: /^Never show/ })
		.click();
	await expect(entry(ida)).toHaveCount(0);
	await commit(page, 'muteDate');
	await page.clock.resume();
	await openHome();
	await expect(entry(ida)).toHaveCount(0);

	const openDates = async () => {
		await page.goto(`/contacts/${personIdOf(ida)}`);
		await appReady(page);
		await page.locator('[data-edit="dates"]').first().click();
		return page.locator('[data-fact-editor="dates"]').getByTestId('profile-birthday');
	};

	// The profile line reads muted, and fits every width.
	const line = await openDates();
	await expect(line).toContainText('muted');
	for (const size of FITTED_SIZES) {
		await page.setViewportSize(size);
		await expect(line).toBeVisible();
		await expectFitsWidth(page);
	}

	// Show again returns it to Home.
	await line.getByRole('button', { name: 'Show Birthday on Home again' }).click();
	await expect(line).not.toContainText('muted');
	await openHome();
	await expect(entry(ida)).toHaveCount(1);

	// Remove takes the birthday off the profile once its undo window has passed.
	const again = await openDates();
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
	await again.getByRole('button', { name: 'Remove Birthday' }).click();
	await expect(again).toHaveCount(0);
	await commit(page, 'removeBirthday');
	await page.clock.resume();
	await page.goto(`/contacts/${personIdOf(ida)}`);
	await appReady(page);
	await expect(page.locator('[data-fact="birthday"]')).toHaveCount(0);
	// Positive control: the page itself is there, with the person's name.
	await expect(page.getByRole('heading', { name: ida })).toBeVisible();
	await openHome();
	await expect(entry(ida)).toHaveCount(0);
});
