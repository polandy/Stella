import { expect, FIXED_NOW, test, type Page } from './test';
import { addPerson, appReady, signIn } from './app';
import { expectFitsWidth, PHONE_SIZES, SCHEMES } from './width';
import { UNDO_WINDOW_MS } from '../src/lib/undo/pending-removals';

test.use({ shiftedDate: false });

// One person of the Christmas card, unfolded: Bought and Given in one tap, an idea typed in place (docs/dev/02 §2.25.18).

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** Notes an idea through the person page's Gifts card: it puts the person on the Christmas list. */
async function noteIdea(page: Page, title: string): Promise<void> {
	const card = page.locator('#section-gifts');
	await card.getByRole('button', { name: 'Idea', exact: true }).click();
	const form = card.getByTestId('gift-form');
	await form.getByLabel('What?').fill(title);
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(card.getByTestId('gift-ideas').locator('li', { hasText: title })).toHaveCount(1);
}

/** The page's clock stands still until a case lets the undo window pass. */
async function freeze(page: Page): Promise<void> {
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
}

/** Lets the window close and waits for the held answer to go out and the list to be read again. */
async function letWindowPass(page: Page, action: string): Promise<void> {
	const sent = page.waitForResponse(
		(response) => response.request().method() === 'POST' && response.url().includes(action)
	);
	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	await sent;
	await page.clock.resume();
}

async function listedPerson(page: Page, first: string, last: string, idea: string) {
	await addPerson(page, first, last);
	await noteIdea(page, idea);
	return page.url();
}

const VIEWPORTS = [
	{ name: 'phone', width: 412, height: 915 },
	{ name: 'desktop', width: 1194, height: 834 }
];

for (const viewport of VIEWPORTS) {
	test(`${viewport.name}: unfold, add an idea, Bought with Undo, Given, Change day`, async ({
		page
	}) => {
		await page.setViewportSize({ width: viewport.width, height: viewport.height });
		await page.clock.install({ time: new Date(FIXED_NOW) });
		await signIn(page);
		const letters = runLetters();
		const first = `Ottilie${letters}`;
		const last = `Brandmoser${letters}`;
		const gloves = `Gloves ${letters}`;
		const scarf = `Scarf ${letters}`;
		const personPage = await listedPerson(page, first, last, gloves);

		await page.goto('/gifts?view=occasion');
		await appReady(page);
		const person = page
			.getByTestId('gift-christmas-person')
			.filter({ has: page.getByRole('button', { name: `Gifts for ${first}` }) });
		const toggle = person.getByRole('button', { name: `Gifts for ${first}` });
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		await toggle.click();
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		const lines = person.getByTestId('gift-christmas-gift');
		await expect(lines).toHaveCount(1);

		// An empty Add asks for the idea and sends nothing.
		const field = person.getByPlaceholder(`Idea for ${first}…`);
		await person.getByRole('button', { name: 'Add' }).click();
		await expect(person.getByRole('alert')).toHaveText('Write the idea first.');
		await expect(field).toBeFocused();

		// An idea typed in place stands in the row, the field is empty and the toast says so.
		await field.fill(scarf);
		await person.getByRole('button', { name: 'Add' }).click();
		await expect(lines.filter({ hasText: scarf })).toHaveCount(1);
		await expect(field).toHaveValue('');
		await expect(person.getByTestId('gift-christmas-chip')).toHaveText('To buy');
		await expect(page.getByTestId('toast-undo')).toContainText(`Idea noted for ${first}`);
		await freeze(page);

		const scarfLine = lines.filter({ hasText: scarf });
		const glovesLine = lines.filter({ hasText: gloves });
		const toastOf = (text: string) => page.getByTestId('toast-undo').filter({ hasText: text });

		// Bought, then Undo inside the window: the idea is back and nothing was sent.
		const sent: string[] = [];
		page.on('request', (request) => {
			if (request.method() === 'POST' && /markGift(Bought|Given)/.test(request.url()))
				sent.push(request.url());
		});
		await scarfLine.getByRole('button', { name: 'Bought' }).click();
		await expect(scarfLine).toHaveCount(0);
		const bought = toastOf(`“${scarf}” bought`);
		await expect(bought).toHaveCount(1);
		await bought.getByRole('button', { name: 'Undo' }).click();
		await expect(scarfLine).toHaveCount(1);
		expect(sent).toEqual([]);

		// Both bought and the window gone by: the person is Ready.
		await scarfLine.getByRole('button', { name: 'Bought' }).click();
		await glovesLine.getByRole('button', { name: 'Bought' }).click();
		await expect(lines).toHaveCount(0);
		await letWindowPass(page, 'markGiftBought');
		await expect(person.getByTestId('gift-christmas-chip')).toHaveText('Ready');
		await expect(lines).toHaveCount(2);
		await expect(scarfLine.getByRole('button', { name: 'Bought' })).toHaveCount(0);

		// Given: gone from the open lines after the window, and given today for Christmas on the person's page.
		await freeze(page);
		await glovesLine.getByRole('button', { name: 'Given' }).click();
		await expect(glovesLine).toHaveCount(0);
		await expect(toastOf(`“${gloves}” given today`)).toHaveCount(1);
		await letWindowPass(page, 'markGiftGiven');
		await expect(lines).toHaveCount(1);

		// Change day: the held answer is dropped and the give form opens inside the row.
		await freeze(page);
		await scarfLine.getByRole('button', { name: 'Given' }).click();
		await toastOf(`“${scarf}” given today`).getByRole('button', { name: 'Change day' }).click();
		await expect(person.getByTestId('mark-given')).toBeVisible();
		await expect(scarfLine).toHaveCount(1);
		await page.clock.resume();

		await page.goto(personPage);
		const card = page.locator('#section-gifts');
		await card.getByRole('tab', { name: /^Given/ }).click();
		const given = card.getByTestId('gift-year').locator('li', { hasText: gloves });
		await expect(given).toContainText('Christmas');
		await expect(given).toContainText('15 June 2050');
	});
}

test('Undo on the toast of a noted idea takes the idea away again', async ({ page }) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const letters = runLetters();
	const first = `Wilhelmine${letters}`;
	const gloves = `Gloves ${letters}`;
	const scarf = `Scarf ${letters}`;
	await listedPerson(page, first, `Brandmoser${letters}`, gloves);
	await page.goto('/gifts?view=occasion');
	await appReady(page);
	const person = page.getByTestId('gift-christmas-person').filter({
		has: page.getByRole('button', { name: `Gifts for ${first}` })
	});
	await person.getByRole('button', { name: `Gifts for ${first}` }).click();
	await person.getByPlaceholder(`Idea for ${first}…`).fill(scarf);
	await person.getByRole('button', { name: 'Add' }).click();
	const lines = person.getByTestId('gift-christmas-gift');
	await expect(lines.filter({ hasText: scarf })).toHaveCount(1);
	await page.getByTestId('toast-undo').getByRole('button', { name: 'Undo' }).click();
	await expect(lines.filter({ hasText: scarf })).toHaveCount(0);
	await expect(lines.filter({ hasText: gloves })).toHaveCount(1);
});

test.describe('an open row fits the phone', () => {
	test.afterEach(async ({ page }) => {
		await page.goto('/settings');
		await page.getByRole('button', { name: 'English' }).click();
		await expect(page.getByRole('heading', { name: /^Settings$/ })).toBeVisible();
	});

	test('at 320 and 412 px, light and dark, English and German', async ({ page }) => {
		await page.clock.install({ time: new Date(FIXED_NOW) });
		await signIn(page);
		const letters = runLetters();
		const first = `Ottilie${letters}`;
		await listedPerson(
			page,
			first,
			`Brandmoser${letters}`,
			`A very long gift idea name ${letters}`
		);

		for (const german of [false, true]) {
			if (german) {
				await page.goto('/settings');
				await page.getByRole('button', { name: 'Deutsch' }).click();
				await expect(page.getByRole('heading', { name: /^Einstellungen$/ })).toBeVisible();
			}
			for (const size of PHONE_SIZES) {
				for (const scheme of SCHEMES) {
					await page.setViewportSize(size);
					await page.emulateMedia({ colorScheme: scheme });
					await page.goto('/gifts?view=occasion');
					const toggle = page.getByRole('button', {
						name: german ? `Geschenke für ${first}` : `Gifts for ${first}`
					});
					await expect(toggle).toBeVisible();
					await toggle.click();
					const person = page.getByTestId('gift-christmas-person').filter({ has: toggle });
					const card = page.getByTestId('gift-christmas');
					const box = (await card.boundingBox())!;
					for (const button of await person
						.getByTestId('gift-christmas-gift')
						.getByRole('button')
						.all()) {
						const at = (await button.boundingBox())!;
						expect(at.x).toBeGreaterThanOrEqual(box.x);
						expect(at.x + at.width).toBeLessThanOrEqual(box.x + box.width + 1);
					}
					await expect(person.getByTestId('gift-christmas-gift').getByRole('button')).toHaveCount(
						2
					);
					await expectFitsWidth(page);
				}
			}
		}
	});
});
