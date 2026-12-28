import { expect, FIXED_NOW, test, type Page } from './test';
import {
	appReady,
	pickPerson,
	recordAction,
	releaseSelfClaim,
	sayIAm,
	signIn,
	signInAsNina
} from './app';
import { LINK, personIdOf, seedHousehold } from './seed';
import { UNDO_WINDOW_MS } from '../src/lib/undo/pending-removals';

// Nothing done to a surprise for several may give it away to the member it is for (docs/dev/02 §2.25.11, §2.2).

test.use({ shiftedDate: false });

const STAYS =
	'This is a surprise for a member of the household. On their own, the other gifts would give it away.';
const PERSON_STAYS =
	'This person is in a surprise gift for a member of the household. Deleting them would give it away.';

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

const giftsCard = (page: Page) => page.locator('#section-gifts');
const rowOf = (page: Page, title: string) =>
	giftsCard(page).locator('li', { hasText: title }).first();

async function openPersonPage(page: Page, name: string) {
	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);
}

/** Notes one idea for Anna's children, kept from the first of them, who is Nina. */
async function noteSurprise(page: Page, nina: Page, run: string) {
	const anna = `Anna Stumm${run}`;
	const mia = `Mia Stumm${run}`;
	const ben = `Ben Stumm${run}`;
	const otto = `Otto Fremd${run}`;
	const drum = `Drum ${run}`;
	await seedHousehold(
		page,
		[anna, mia, ben, otto],
		[mia, ben].map((child) => ({ from: anna, to: child, type: LINK.parentOf }))
	);
	await sayIAm(nina, mia);
	await page.goto(`/gifts/several?for=${personIdOf(mia)}`);
	await appReady(page);
	const form = page.getByTestId('gift-group-form');
	await form.getByLabel('What?').fill(drum);
	await form.getByRole('button', { name: `Children of ${anna}` }).click();
	await form.getByText(`Everyone but ${mia}`, { exact: true }).click();
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(page).toHaveURL(new RegExp(`/contacts/${personIdOf(mia)}#section-gifts$`));
	await expect(rowOf(page, drum).getByTestId('gift-surprise')).toBeVisible();
	return { mia, ben, otto, drum };
}

/** Holds the clock, does `remove`, closes the undo window and returns once the server answered. */
async function sendHeld(page: Page, action: string, remove: () => Promise<void>) {
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
	await remove();
	await expect(page.getByTestId('toast-undo')).toBeVisible();
	const sent = page.waitForResponse(
		(response) => response.request().method() === 'POST' && response.url().includes(action)
	);
	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	await sent;
	await page.clock.resume();
}

const removeFromCard = (page: Page, title: string) =>
	sendHeld(page, 'removeGift', () =>
		rowOf(page, title)
			.getByRole('button', { name: `Remove “${title}”` })
			.click()
	);

test.beforeEach(async ({ page }) => {
	// The page's clock is under the test's hand: only `runFor` ends an undo window.
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
});

test('a surprise for a member refuses whatever would give it away, until the other gifts are gone', async ({
	page,
	browser
}) => {
	const nina = await signInAsNina(browser);
	try {
		const { mia, ben, drum } = await noteSurprise(page, nina, runLetters());

		// From the member's card: the row comes back, and a toast says why.
		await openPersonPage(page, mia);
		await removeFromCard(page, drum);
		await expect(page.getByTestId('toasts')).toContainText(STAYS);
		await expect(rowOf(page, drum)).toBeVisible();

		// From *Who has it?*: the reason stands on the sheet, which covers the toast.
		await openPersonPage(page, mia);
		await rowOf(page, drum).getByTestId('gift-also-for').click();
		const panel = page.getByTestId('gift-group-panel');
		await expect(panel.getByTestId('group-member')).toHaveCount(2);
		await expect(panel.getByText(STAYS)).toHaveCount(0);
		await sendHeld(page, 'removeGroupGift', async () => {
			await panel.getByRole('button', { name: `More for ${mia}` }).click();
			await page.getByRole('menuitem', { name: `Remove for ${mia}` }).click();
		});
		await expect(panel.getByText(STAYS)).toBeVisible();
		await expect(panel.getByTestId('group-member')).toHaveCount(2);

		// Deleting the member's own person reopens the step with the reason.
		await openPersonPage(page, mia);
		await expect(page.getByText(PERSON_STAYS)).toHaveCount(0);
		await recordAction(page, 'Delete for good');
		await page.getByRole('button', { name: `Delete ${mia}`, exact: true }).click();
		await expect(page.getByText(PERSON_STAYS)).toBeVisible();
		await expect(page.getByRole('heading', { name: mia })).toBeVisible();

		// The other gift first: it goes, then the member's does.
		await openPersonPage(page, ben);
		await removeFromCard(page, drum);
		await openPersonPage(page, ben);
		await expect(giftsCard(page)).toContainText('No gift ideas yet.');
		await openPersonPage(page, mia);
		await removeFromCard(page, drum);
		await openPersonPage(page, mia);
		await expect(giftsCard(page)).toContainText('No gift ideas yet.');
	} finally {
		await releaseSelfClaim(nina);
		await nina.context().close();
	}
});

test('passing on another gift of a surprise is refused with the reason', async ({
	page,
	browser
}) => {
	const nina = await signInAsNina(browser);
	try {
		const { ben, otto, drum } = await noteSurprise(page, nina, runLetters());

		await openPersonPage(page, ben);
		await sendHeld(page, 'markGiftBought', async () => {
			await rowOf(page, drum).getByTestId('gift-buy-open').click();
			await rowOf(page, drum).getByTestId('gift-buy-save').click();
		});
		const row = rowOf(page, drum);
		await row.getByTestId('gift-move-open').click();
		const move = row.getByTestId('gift-move');
		await pickPerson(move.getByRole('combobox'), otto);
		await expect(move.getByText(STAYS)).toHaveCount(0);
		await move.getByRole('button', { name: 'Pass on', exact: true }).click();
		await expect(move.getByText(STAYS)).toBeVisible();

		await openPersonPage(page, ben);
		await expect(rowOf(page, drum).getByTestId('gift-not-bought')).toBeVisible();
		await openPersonPage(page, otto);
		await expect(giftsCard(page)).toContainText('No gift ideas yet.');
	} finally {
		await releaseSelfClaim(nina);
		await nina.context().close();
	}
});
