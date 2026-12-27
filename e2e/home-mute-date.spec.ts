import { expect, FIXED_NOW, test, type Page } from './test';
import { appReady, openEverythingAhead, serverToday, signIn } from './app';
import { personIdOf, seedHousehold } from './seed';
import { expectFitsWidth } from './width';
import { UNDO_WINDOW_MS } from '../src/lib/undo/pending-removals';

// Muting a date from Home (docs/dev/02 §2.13.3).

test.use({ shiftedDate: false });

// Muting a *Coming up* entry and showing it again (docs/dev/02 §2.13.2, §2.13.3).

const SIZES = [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
];

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** Lets the held mute go once its undo window has closed, and waits for it to arrive. */
async function commitMute(page: Page): Promise<void> {
	const committed = page.waitForResponse(
		(response) => response.request().method() === 'POST' && response.url().includes('muteDate')
	);
	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	await committed;
}

test('a muted Coming up entry leaves Home, comes back with Undo, and returns through Show again', async ({
	page
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const today = await serverToday(page);
	// Today, ahead of every other spec's dates: Home's list keeps only the soonest few.
	const day = today;
	const letters = runLetters();
	const muted = `Marlene Stumm${letters}`;
	const neighbour = `Norbert Nachbar${letters}`;
	await seedHousehold(page, [muted, neighbour], [], {}, [], [], [], {}, {}, {}, {}, {}, [], {
		[muted]: [{ kind: 'anniversary', date: `2001${day.slice(4)}`, remind: true }],
		[neighbour]: [{ kind: 'anniversary', date: `2002${day.slice(4)}`, remind: true }]
	});

	const entry = (name: string) => page.getByTestId('coming-up').locator('li', { hasText: name });
	const hide = () => entry(muted).getByRole('button', { name: /^Never show/ });
	const toast = page.getByTestId('toast-undo');
	const openHome = async () => {
		await page.goto('/');
		await openEverythingAhead(page);
		await expect(entry(neighbour)).toHaveCount(1);
	};

	// Hidden at once with the toast; Undo puts it back.
	await openHome();
	await expect(entry(muted)).toHaveCount(1);
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
	await hide().click();
	await expect(entry(muted)).toHaveCount(0);
	await expect(toast).toContainText(`Hidden for good: ${muted}`);
	await toast.getByRole('button', { name: 'Undo' }).click();
	await expect(entry(muted)).toHaveCount(1);

	// Muted again and let go: after a reload it stays hidden while the neighbour is still there.
	await hide().click();
	await expect(entry(muted)).toHaveCount(0);
	await commitMute(page);
	await page.clock.resume();
	await openHome();
	await expect(entry(muted)).toHaveCount(0);
	for (const size of SIZES) {
		await page.setViewportSize(size);
		await expect(entry(neighbour)).toBeVisible();
		await expectFitsWidth(page);
	}

	// On the person page the date reads muted; Show again returns it to Home.
	await page.goto(`/contacts/${personIdOf(muted)}`);
	await appReady(page);
	await page.locator('[data-edit="dates"]').first().click();
	const dates = page.locator('[data-fact-editor="dates"]');
	const row = dates.getByTestId('dates-list').locator('li', { hasText: 'Anniversary' });
	await expect(row).toContainText('muted');
	await row.getByRole('button', { name: 'Show Anniversary on Home again' }).click();
	await expect(row).not.toContainText('muted');
	await openHome();
	await expect(entry(muted)).toHaveCount(1);
});

test('the stream loading its next page leaves a held mute its Undo', async ({ page }) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	// Under this chip the demo alone holds more than one page (`stream-pages.spec.ts`).
	await page.goto('/?kind=relationship');
	await openEverythingAhead(page);
	const hides = page.getByTestId('coming-up').getByRole('button', { name: /^Never show/ });
	const label = (await hides.first().getAttribute('aria-label')) ?? '';
	const hide = page.getByRole('button', { name: label, exact: true });
	const foot = page.getByTestId('stream-foot');
	const toast = page.getByTestId('toast-undo');
	const sent: string[] = [];
	page.on('request', (request) => sent.push(request.url()));

	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
	await expect(foot).toHaveAttribute('data-pages', '1');
	await hide.click();
	await expect(hide).toHaveCount(0);
	await foot.scrollIntoViewIfNeeded();
	await expect(foot).toHaveAttribute('data-pages', '2');

	await expect(toast).toContainText('Hidden for good');
	await toast.getByRole('button', { name: 'Undo' }).click();
	await expect(hide).toHaveCount(1);
	expect(sent.filter((url) => url.includes('muteDate'))).toEqual([]);
});
