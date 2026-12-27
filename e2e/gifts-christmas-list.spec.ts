import { expect, FIXED_NOW, test, type Page } from './test';
import { addPerson, appReady, fillDate, pickPerson, releaseSelfClaim, signIn } from './app';
import { DEMO_ADMIN_PASSWORD, DEMO_MEMBER_EMAIL } from '../src/lib/server/db/demo-constants';
import { expectFitsWidth, PHONE_SIZES, SCHEMES } from './width';
import { UNDO_WINDOW_MS } from '../src/lib/undo/pending-removals';
import { REPORT_REACHABILITY } from '../src/lib/pwa/reachability';

// The Christmas list (docs/dev/02 §2.25.18).

test.use({ shiftedDate: false });

// One person of the Christmas card, unfolded: Bought and Given in one tap, an idea typed in place (docs/dev/02 §2.25.18).

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** Notes an idea through the person page's Gifts card: it puts the person on the Christmas list. */
async function noteIdea(page: Page, title: string, hiddenFrom?: string): Promise<void> {
	const card = page.locator('#section-gifts');
	await card.getByRole('button', { name: 'Idea', exact: true }).click();
	const form = card.getByTestId('gift-form');
	await form.getByLabel('What?').fill(title);
	if (hiddenFrom) await form.getByText(`Everyone but ${hiddenFrom}`, { exact: true }).click();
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
	// A toast holds its window while pointed at or focused, and may appear under the last click.
	await page.mouse.move(0, 0);
	await page.evaluate(() => {
		if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
	});
	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	await sent;
	await page.clock.resume();
}

async function listedPerson(page: Page, first: string, last: string, idea: string) {
	await addPerson(page, first, last);
	await noteIdea(page, idea);
	return page.url();
}

/** The row of one person on the Christmas card, found by first name. */
const personRow = (page: Page, first: string, german = false) =>
	page.getByTestId('gift-christmas-person').filter({
		has: page.getByRole('button', { name: `${german ? 'Geschenke für' : 'Gifts for'} ${first}` })
	});

const VIEWPORTS = [
	{ name: 'phone', width: 412, height: 915 },
	{ name: 'desktop', width: 1194, height: 834 }
];

for (const viewport of VIEWPORTS) {
	test(`${viewport.name}: unfold, add an idea, Bought with Undo, Given, Change day`, async ({
		page,
		baseURL
	}) => {
		await page.setViewportSize({ width: viewport.width, height: viewport.height });
		await page.clock.install({ time: new Date(FIXED_NOW) });
		await signIn(page);
		const letters = runLetters();
		const first = `Ottilie${letters}`;
		const last = `Brandmoser${letters}`;
		const gloves = `Gloves ${letters}`;
		const mittens = `Mittens ${letters}`;
		const scarf = `Scarf ${letters}`;
		const personPage = await listedPerson(page, first, last, gloves);
		await noteIdea(page, mittens);

		await page.goto('/gifts?view=occasion');
		await appReady(page);
		const person = personRow(page, first);
		const toggle = person.getByRole('button', { name: `Gifts for ${first}` });
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		await expect(toggle).not.toHaveAttribute('aria-controls');
		await toggle.click();
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		await expect(toggle).toHaveAttribute('aria-controls', /.+/);
		await expect(toggle).toHaveAccessibleDescription(/2 ideas, nothing bought\s*To buy/);
		const lines = person.getByTestId('gift-christmas-gift');
		await expect(lines).toHaveCount(2);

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
		const mittensLine = lines.filter({ hasText: mittens });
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

		// All bought and the window gone by: the person is Ready.
		await scarfLine.getByRole('button', { name: 'Bought' }).click();
		await glovesLine.getByRole('button', { name: 'Bought' }).click();
		await mittensLine.getByRole('button', { name: 'Bought' }).click();
		await expect(lines).toHaveCount(0);
		await letWindowPass(page, 'markGiftBought');
		await expect(person.getByTestId('gift-christmas-chip')).toHaveText('Ready');
		await expect(lines).toHaveCount(3);
		await expect(scarfLine.getByRole('button', { name: 'Bought' })).toHaveCount(0);

		// Given: gone from the open lines after the window.
		await freeze(page);
		await glovesLine.getByRole('button', { name: 'Given' }).click();
		await expect(glovesLine).toHaveCount(0);
		await expect(toastOf(`“${gloves}” given today`)).toHaveCount(1);
		await letWindowPass(page, 'markGiftGiven');
		await expect(lines).toHaveCount(2);

		// Change day on a row folded meanwhile: it opens again with the give form, and Cancel sends nothing.
		await freeze(page);
		sent.length = 0;
		await scarfLine.getByRole('button', { name: 'Given' }).click();
		await toggle.click();
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		await toastOf(`“${scarf}” given today`).getByRole('button', { name: 'Change day' }).click();
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		const form = person.getByTestId('mark-given');
		await expect(form).toBeVisible();
		await expect(scarfLine).toHaveCount(1);
		await form.getByRole('button', { name: 'Cancel' }).click();
		await expect(form).toHaveCount(0);
		await expect(scarfLine).toHaveCount(1);
		expect(sent).toEqual([]);

		// A refusal stays in the form: the scarf was given from elsewhere meanwhile.
		await scarfLine.getByRole('button', { name: 'Given' }).click();
		await toastOf(`“${scarf}” given today`).getByRole('button', { name: 'Change day' }).click();
		await expect(form).toBeVisible();
		const gone = await page.request.post('/gifts?/markGiftGiven', {
			headers: { origin: baseURL!, 'x-sveltekit-action': 'true' },
			multipart: {
				giftId: await form.locator('input[name="giftId"]').inputValue(),
				contactId: await form.locator('input[name="contactId"]').inputValue(),
				givenOn: '2050-06-15',
				occasionChoice: 'christmas'
			}
		});
		expect(gone.ok()).toBe(true);
		await form.getByRole('button', { name: 'Mark as given', exact: true }).click();
		await expect(form.getByRole('alert')).toHaveText('This gift was already given.');
		await form.getByRole('button', { name: 'Cancel' }).click();

		// Saved as on the Gifts card: another day, and the line leaves.
		await mittensLine.getByRole('button', { name: 'Given' }).click();
		await toastOf(`“${mittens}” given today`).getByRole('button', { name: 'Change day' }).click();
		await expect(form).toBeVisible();
		await fillDate(form, 'On', '2050-06-12');
		await form.getByRole('button', { name: 'Mark as given', exact: true }).click();
		await expect(form).toHaveCount(0);
		await expect(mittensLine).toHaveCount(0);
		await page.clock.resume();

		await page.goto(personPage);
		const card = page.locator('#section-gifts');
		await card.getByRole('tab', { name: /^Given/ }).click();
		const given = card.getByTestId('gift-year');
		for (const [title, day] of [
			[gloves, '15 June 2050'],
			[mittens, '12 June 2050'],
			[scarf, '15 June 2050']
		] as const) {
			const row = given.locator('li', { hasText: title });
			await expect(row).toContainText('Christmas');
			await expect(row).toContainText(day);
		}
	});
}

test('a person without a gift shows the field and the link, and the idea stops at 200 characters', async ({
	page
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const letters = runLetters();
	const first = `Cordula${letters}`;
	const gloves = `Gloves ${letters}`;
	const personPage = await listedPerson(page, first, `Brandmoser${letters}`, gloves);
	await page.goto('/gifts?view=occasion');
	await appReady(page);
	const person = personRow(page, first);
	await person.getByRole('button', { name: `Gifts for ${first}` }).click();
	await freeze(page);
	const line = person.getByTestId('gift-christmas-gift').filter({ hasText: gloves });
	await line.getByRole('button', { name: 'Given' }).click();
	await letWindowPass(page, 'markGiftGiven');
	await expect(person.getByTestId('gift-christmas-gift')).toHaveCount(0);
	await expect(person.getByPlaceholder(`Idea for ${first}…`)).toHaveAttribute('maxlength', '200');
	const link = person.getByRole('link', { name: `Open ${first}’s page` });
	await expect(link).toHaveAttribute('href', new URL(personPage).pathname + '#section-gifts');
});

test('Change day once the card is gone keeps the answer held, and it is given today', async ({
	page
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const letters = runLetters();
	const first = `Waltraud${letters}`;
	const kite = `Kite ${letters}`;
	const personPage = await listedPerson(page, first, `Brandmoser${letters}`, kite);
	await page.goto('/gifts?view=occasion');
	await appReady(page);
	const person = personRow(page, first);
	await person.getByRole('button', { name: `Gifts for ${first}` }).click();
	await freeze(page);
	await person
		.getByTestId('gift-christmas-gift')
		.filter({ hasText: kite })
		.getByRole('button', { name: 'Given' })
		.click();
	await page.getByRole('tab', { name: 'By person' }).click();
	await expect(person).toHaveCount(0);
	const toast = page.getByTestId('toast-undo').filter({ hasText: `“${kite}” given today` });
	await toast.getByRole('button', { name: 'Change day' }).click();
	await expect(page.getByTestId('mark-given')).toHaveCount(0);
	await expect(toast).toHaveCount(1);
	await letWindowPass(page, 'markGiftGiven');

	await page.goto(personPage);
	const card = page.locator('#section-gifts');
	await card.getByRole('tab', { name: /^Given/ }).click();
	const row = card.getByTestId('gift-year').locator('li', { hasText: kite });
	await expect(row).toContainText('Christmas');
	await expect(row).toContainText('15 June 2050');
});

test('a surprise line says who it is hidden from', async ({ page, browser }) => {
	await signIn(page);
	const letters = runLetters();
	const first = `Hiltrud${letters}`;
	const name = `${first} Schenk${letters}`;
	const scarf = `Scarf ${letters}`;
	await addPerson(page, first, `Schenk${letters}`);
	const personPage = page.url();
	// The household's other member is this person, so a gift can be kept from them.
	const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
	const nina = await context.newPage();
	try {
		await nina.goto('/login');
		await nina.getByLabel('Email').fill(DEMO_MEMBER_EMAIL);
		await nina.getByLabel('Password').fill(DEMO_ADMIN_PASSWORD);
		await nina.getByRole('button', { name: 'Sign in', exact: true }).click();
		await expect(nina.getByRole('heading', { name: 'What happened?' })).toBeVisible();
		await appReady(nina);
		await nina.goto('/settings');
		await pickPerson(nina.getByLabel('Which of these people is you'), name);
		await nina.getByRole('button', { name: 'Save' }).click();
		await expect(nina.getByText('Saved.')).toBeVisible();

		await page.goto(personPage);
		await noteIdea(page, scarf, name);
		await page.goto('/gifts?view=occasion');
		await appReady(page);
		const person = personRow(page, first);
		await person.getByRole('button', { name: `Gifts for ${first}` }).click();
		const line = person.getByTestId('gift-christmas-gift').filter({ hasText: scarf });
		await expect(line.getByTestId('gift-surprise')).toHaveText(`hidden from ${first}`);

		// Nina is the one it is kept from: she sees no such idea.
		await nina.goto('/gifts?view=occasion');
		await expect(nina.getByRole('heading', { name: 'Gift ideas', level: 1 })).toBeVisible();
		await expect(nina.getByText(scarf)).toHaveCount(0);
	} finally {
		await releaseSelfClaim(nina);
		await context.close();
	}
});

test('Undo on the toast of a noted idea takes the idea away again, and says when it cannot', async ({
	page
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const letters = runLetters();
	const first = `Wilhelmine${letters}`;
	const gloves = `Gloves ${letters}`;
	const scarf = `Scarf ${letters}`;
	const kite = `Kite ${letters}`;
	await listedPerson(page, first, `Brandmoser${letters}`, gloves);
	await page.goto('/gifts?view=occasion');
	await appReady(page);
	const person = personRow(page, first);
	await person.getByRole('button', { name: `Gifts for ${first}` }).click();
	const lines = person.getByTestId('gift-christmas-gift');
	const note = async (title: string) => {
		await person.getByPlaceholder(`Idea for ${first}…`).fill(title);
		await person.getByRole('button', { name: 'Add' }).click();
		await expect(lines.filter({ hasText: title })).toHaveCount(1);
	};
	const toast = page.getByTestId('toast-undo');

	await note(scarf);
	await toast.getByRole('button', { name: 'Undo' }).click();
	await expect(lines.filter({ hasText: scarf })).toHaveCount(0);
	await expect(lines.filter({ hasText: gloves })).toHaveCount(1);

	// The take-back is refused by the network: the idea stays and the toast says so.
	await page.route(/removeIdea/, (route) => route.abort());
	await note(kite);
	await toast
		.filter({ hasText: `Idea noted for ${first}` })
		.getByRole('button', { name: 'Undo' })
		.click();
	await expect(page.getByText('Could not save the gift.')).toBeVisible();
	await expect(lines.filter({ hasText: kite })).toHaveCount(1);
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
					// Hydrated before the click, in the reader's language.
					await expect(
						page
							.getByTestId('top-bar')
							.getByRole('button', { name: german ? 'Suche' : 'Search', includeHidden: true })
					).toBeEnabled();
					const toggle = page.getByRole('button', {
						name: german ? `Geschenke für ${first}` : `Gifts for ${first}`
					});
					await expect(toggle).toBeVisible();
					await toggle.click();
					const person = page.getByTestId('gift-christmas-person').filter({ has: toggle });
					await expect(person.getByTestId('gift-christmas-gift').getByRole('button')).toHaveCount(
						2
					);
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
					await expectFitsWidth(page);
				}
			}
		}
	});
});

test('somebody is put on the Christmas list by hand and taken off again, each with an Undo', async ({
	page
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const letters = runLetters();
	const first = `Cordula${letters}`;
	const last = `Brandmoser${letters}`;
	await addPerson(page, first, last);
	const ideaFirst = `Dietlinde${letters}`;
	await listedPerson(page, ideaFirst, last, `Gloves ${letters}`);

	await page.goto('/gifts?view=occasion');
	await appReady(page);
	const row = personRow(page, first);
	const toast = page.getByTestId('toast-undo');
	const isOn = toast.filter({ hasText: `${first} is on the Christmas list` });
	const isOff = toast.filter({ hasText: `${first} is off the Christmas list` });
	const someone = page.getByRole('button', { name: 'Someone else for Christmas' });
	const field = page.getByPlaceholder('Type a name…');
	const putOn = async () => {
		await someone.click();
		await field.fill(`${first} ${last}`);
		await page
			.getByTestId('person-search-listbox')
			.getByRole('option', { name: `${first} ${last}` })
			.click();
		await expect(row.getByTestId('gift-christmas-chip')).toHaveText('Nothing');
		await expect(isOn).toBeVisible();
	};

	// Escape and a tap outside close the picker and change nothing.
	await someone.click();
	await expect(field).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(field).toHaveCount(0);
	await expect(someone).toBeVisible();
	await someone.click();
	await page.getByTestId('gift-christmas').getByRole('heading').click();
	await expect(field).toHaveCount(0);
	await expect(row).toHaveCount(0);

	// The picker offers nobody who is on the list already.
	await someone.click();
	await field.fill(ideaFirst);
	await expect(page.getByTestId('person-search-listbox')).not.toContainText(ideaFirst);
	await page.keyboard.press('Escape');

	await putOn();
	await isOn.getByRole('button', { name: 'Undo' }).click();
	await expect(row).toHaveCount(0);

	await putOn();
	await row.getByRole('button', { name: `Gifts for ${first}` }).click();
	await row.getByRole('button', { name: `Take off the list: ${first}` }).click();
	await expect(row).toHaveCount(0);
	await expect(isOff).toBeVisible();
	await isOff.getByRole('button', { name: 'Undo' }).click();
	await expect(row.getByTestId('gift-christmas-chip')).toHaveText('Nothing');

	// A person with an idea is on the list because of it: nothing to take off.
	const withIdea = personRow(page, ideaFirst);
	await withIdea.getByRole('button', { name: `Gifts for ${ideaFirst}` }).click();
	await expect(withIdea.getByTestId('gift-christmas-panel')).toBeVisible();
	await expect(withIdea.getByRole('button', { name: /^Take off the list/ })).toHaveCount(0);
});

test('a person listed through a gift last year: Undo of take off, and of a put-on after it', async ({
	page
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const letters = runLetters();
	const first = `Gunhild${letters}`;
	const last = `Brandmoser${letters}`;
	const gloves = `Gloves ${letters}`;
	await listedPerson(page, first, last, gloves);
	await page.goto('/gifts?view=occasion');
	await appReady(page);
	const row = personRow(page, first);
	await row.getByRole('button', { name: `Gifts for ${first}` }).click();
	await row
		.getByTestId('gift-christmas-gift')
		.filter({ hasText: gloves })
		.getByRole('button', { name: 'Given' })
		.click();
	await page
		.getByTestId('toast-undo')
		.filter({ hasText: `“${gloves}” given today` })
		.getByRole('button', { name: 'Change day' })
		.click();
	const form = row.getByTestId('mark-given');
	await fillDate(form, 'On', '2049-12-24');
	await form.getByRole('button', { name: 'Mark as given', exact: true }).click();
	await expect(form).toHaveCount(0);
	await expect(row.getByTestId('gift-christmas-chip')).toHaveText('Nothing');

	const toast = page.getByTestId('toast-undo');
	const isOff = toast.filter({ hasText: `${first} is off the Christmas list` });
	const isOn = toast.filter({ hasText: `${first} is on the Christmas list` });
	await row.getByRole('button', { name: `Take off the list: ${first}` }).click();
	await expect(row).toHaveCount(0);
	await isOff.getByRole('button', { name: 'Undo' }).click();
	await expect(row.getByTestId('gift-christmas-chip')).toHaveText('Nothing');

	await row.getByRole('button', { name: `Gifts for ${first}` }).click();
	await row.getByRole('button', { name: `Take off the list: ${first}` }).click();
	await expect(row).toHaveCount(0);
	await page.getByRole('button', { name: 'Someone else for Christmas' }).click();
	await page.getByPlaceholder('Type a name…').fill(`${first} ${last}`);
	await page
		.getByTestId('person-search-listbox')
		.getByRole('option', { name: `${first} ${last}` })
		.click();
	await expect(row.getByTestId('gift-christmas-chip')).toHaveText('Nothing');
	await isOn.getByRole('button', { name: 'Undo' }).click();
	await expect(row).toHaveCount(0);
});

test('an Undo the network refuses stays on the list and says so', async ({ page }) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const letters = runLetters();
	const first = `Isolde${letters}`;
	const last = `Brandmoser${letters}`;
	await addPerson(page, first, last);
	await page.goto('/gifts?view=occasion');
	await appReady(page);
	const row = personRow(page, first);
	await page.getByRole('button', { name: 'Someone else for Christmas' }).click();
	await page.getByPlaceholder('Type a name…').fill(`${first} ${last}`);
	await page
		.getByTestId('person-search-listbox')
		.getByRole('option', { name: `${first} ${last}` })
		.click();
	await expect(row.getByTestId('gift-christmas-chip')).toHaveText('Nothing');
	await page.route(/clearListEntry/, (route) => route.abort());
	await page
		.getByTestId('toast-undo')
		.filter({ hasText: `${first} is on the Christmas list` })
		.getByRole('button', { name: 'Undo' })
		.click();
	await expect(page.getByTestId('gift-christmas-error')).toHaveText('Could not save the gift.');
	await expect(row).toHaveCount(1);
});

/** What the service worker tells the page; this project runs without one, so the case says it. */
const reportReach = (page: Page, reachable: boolean) =>
	page.evaluate(
		(data) => {
			navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data }));
		},
		{ type: REPORT_REACHABILITY, reachable }
	);

test('out of reach, both list buttons wait for the connection', async ({ page }) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const letters = runLetters();
	const first = `Ottilie${letters}`;
	const last = `Brandmoser${letters}`;
	await addPerson(page, first, last);
	await page.goto('/gifts?view=occasion');
	await appReady(page);
	const someone = page.getByRole('button', { name: 'Someone else for Christmas' });
	await someone.click();
	await page.getByPlaceholder('Type a name…').fill(`${first} ${last}`);
	await page
		.getByTestId('person-search-listbox')
		.getByRole('option', { name: `${first} ${last}` })
		.click();
	const row = personRow(page, first);
	await row.getByRole('button', { name: `Gifts for ${first}` }).click();
	const takeOff = row.getByRole('button', { name: `Take off the list: ${first}` });
	await expect(takeOff).toBeEnabled();
	await reportReach(page, false);
	await expect(takeOff).toBeDisabled();
	await expect(takeOff).toHaveAttribute('title', 'Needs a connection');
	await expect(someone).toBeDisabled();
	await expect(someone).toHaveAttribute('title', 'Needs a connection');
	await reportReach(page, true);
	await expect(takeOff).toBeEnabled();
});

test.describe('the picker of the Christmas card fits the phone', () => {
	test.afterEach(async ({ page }) => {
		await page.goto('/settings');
		await page.getByRole('button', { name: 'English' }).click();
		await expect(page.getByRole('heading', { name: /^Settings$/ })).toBeVisible();
	});

	test('at 320 and 412 px, light and dark, English and German', async ({ page }) => {
		await page.clock.install({ time: new Date(FIXED_NOW) });
		await signIn(page);
		const letters = runLetters();
		await addPerson(page, `Eulalia${letters}`, `Brandmoser${letters}`);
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
					await expect(
						page
							.getByTestId('top-bar')
							.getByRole('button', { name: german ? 'Suche' : 'Search', includeHidden: true })
					).toBeEnabled();
					await page
						.getByRole('button', {
							name: german ? 'Noch jemand für Weihnachten' : 'Someone else for Christmas'
						})
						.click();
					const field = page.getByPlaceholder(german ? 'Namen tippen…' : 'Type a name…');
					await field.fill('Eulalia');
					await expect(page.getByTestId('person-search-listbox')).toBeVisible();
					await expectFitsWidth(page);
				}
			}
		}
	});
});
