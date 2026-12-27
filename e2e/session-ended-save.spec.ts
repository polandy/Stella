import { expect, test, type BrowserContext, type Page } from './test';
import { addPerson, appReady, fillDate, identityRow, openPerson, signIn } from './app';
import { seedHousehold } from './seed';
import { expectFitsWidth, FITTED_SIZES } from './width';

// A save sent after the session ended (docs/dev/02 §2.1.1): the action answers with a redirect to sign in, so the editor keeps the text and says it was not saved; people are invented.

const NOT_SAVED = 'Could not save the changes. Try again.';

function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** The session ends here alone: only this context's cookie goes, the server session of others stays. */
async function sessionEnds(context: BrowserContext): Promise<void> {
	await context.clearCookies();
}

/** The state on screen fits each fitted size: nothing scrolls sideways or reaches past the viewport. */
async function fitsEverySize(page: Page): Promise<void> {
	for (const size of FITTED_SIZES) {
		await page.setViewportSize(size);
		await expectFitsWidth(page);
	}
}

async function personPage(page: Page): Promise<string> {
	await addPerson(page, 'Rosalind', `Abmeld${runLetters()}`);
	return page.url();
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('a journal edit saved after the session ended keeps the editor and its text', async ({
	page,
	context
}) => {
	const journal = `${new URL(await personPage(page)).pathname}/journal`;
	await page.goto(journal);
	await appReady(page);
	await page.getByRole('button', { name: 'Write a moment' }).click();
	await page.getByRole('textbox', { name: 'Moment', exact: true }).fill('Walked to the lake');
	await page.getByRole('button', { name: 'Save moment' }).click();
	await expect(page.getByText('Walked to the lake')).toBeVisible();

	await page.getByRole('button', { name: 'Edit moment' }).click();
	const field = page.getByRole('textbox', { name: 'Moment', exact: true });
	await field.fill('Walked to the lake and swam across it twice');
	await sessionEnds(context);
	await page.getByRole('button', { name: 'Save changes' }).click();

	await expect(page.getByText(NOT_SAVED)).toBeVisible();
	await expect(field).toHaveValue('Walked to the lake and swam across it twice');
	await fitsEverySize(page);
});

test('a note edit saved after the session ended keeps the editor and its text', async ({
	page,
	context
}) => {
	await personPage(page);
	const card = page.locator('#section-notes');
	await card.getByRole('button', { name: 'Add note' }).click();
	await page.getByRole('textbox', { name: 'Note' }).fill('Likes pears');
	await card.getByRole('button', { name: 'Add note' }).click();
	await expect(card.locator('li', { hasText: 'Likes pears' })).toHaveCount(1);

	await card
		.locator('li', { hasText: 'Likes pears' })
		.getByRole('button', { name: 'Edit note' })
		.click();
	const field = page.getByRole('textbox', { name: 'Note' });
	await field.fill('Likes pears, never quinces');
	await sessionEnds(context);
	await page.getByRole('button', { name: 'Save', exact: true }).click();

	await expect(card.getByText(NOT_SAVED)).toBeVisible();
	await expect(field).toHaveValue('Likes pears, never quinces');
	await fitsEverySize(page);
});

test('an interaction edit saved after the session ended keeps the editor and its text', async ({
	page,
	context
}) => {
	await personPage(page);
	const card = page.locator('#section-story');
	await card.getByRole('button', { name: 'Log contact' }).click();
	await card.getByLabel('Kind').selectOption('met');
	await fillDate(card, 'Day', '2026-09-12');
	await card.getByPlaceholder('What happened? (optional)').fill('Coffee at the station');
	await card.getByRole('button', { name: 'Log interaction' }).click();
	const item = card.locator('[data-story-item]', { hasText: 'Coffee at the station' });
	await expect(item).toHaveCount(1);

	await item.getByRole('button', { name: 'Edit interaction' }).click();
	const editor = page.getByTestId('interaction-editor');
	const title = editor.getByPlaceholder('What happened? (optional)');
	await title.fill('Coffee at the station, then the long walk home');
	await sessionEnds(context);
	await editor.getByRole('button', { name: 'Save', exact: true }).click();

	await expect(editor.getByText(NOT_SAVED)).toBeVisible();
	await expect(title).toHaveValue('Coffee at the station, then the long walk home');
	await fitsEverySize(page);
});

test('a save after the session ended keeps the typed text, and goes through once signed in again', async ({
	page,
	context
}) => {
	const person = `Lotte Abmeld${runLetters()}`;
	await seedHousehold(page, [person]);
	await openPerson(page, new RegExp(person));
	const slot = await identityRow(page, page.locator('[data-fact="job"][data-slot]'));
	await slot.getByRole('button', { name: 'Add job' }).click();
	const editor = page.getByTestId('identity-facts').getByTestId('job-editor');
	await editor.getByLabel('Job title').fill('Glockengiesserin');
	const address = page.url();

	await sessionEnds(context);
	await editor.getByRole('button', { name: 'Save' }).click();

	const notice = page.getByTestId('toast-notice');
	await expect(notice).toHaveText(/Not saved: you are signed out\. Sign in, then save again\./);
	await expect(notice).toHaveCount(1);
	await expect(editor.getByLabel('Job title')).toHaveValue('Glockengiesserin');
	expect(page.url()).toBe(address);
	await fitsEverySize(page);

	const opened = context.waitForEvent('page');
	await notice.getByRole('link', { name: 'Sign in' }).click();
	const tab = await opened;
	await tab.getByRole('button', { name: 'Sign in as demo user' }).click();
	await expect(tab.getByRole('heading', { name: 'What happened?' })).toBeVisible();
	await tab.close();

	await editor.getByRole('button', { name: 'Save' }).click();
	await expect(editor).toHaveCount(0);
	await expect(page.getByTestId('person-job')).toHaveText('Glockengiesserin');
});

test('showing a muted date again after the session ended does not say it is shown', async ({
	page,
	context
}) => {
	const person = `Signe Abmeld${runLetters()}`;
	await seedHousehold(page, [person], [], {}, [], [], [], {}, {}, {}, {}, {}, [], {
		[person]: [{ kind: 'anniversary', date: '2001-05-17', remind: false }]
	});
	await openPerson(page, new RegExp(person));
	await page.locator('[data-edit="dates"]').first().click();
	const show = page.getByRole('button', { name: 'Show Anniversary on Home again' });
	await expect(show).toBeVisible();

	await sessionEnds(context);
	await show.click();

	const notice = page.getByTestId('toast-notice');
	await expect(notice).toHaveText(/Not saved: you are signed out\. Sign in, then save again\./);
	await expect(page.getByText('Shown on Home again')).toHaveCount(0);
	await expect(show).toBeVisible();
	await fitsEverySize(page);
});

test('a sheet saved after the session ended offers Sign in inside the sheet', async ({
	page,
	context
}) => {
	const title = `Kite ${runLetters()}`;
	await page.goto('/gifts/stock');
	await appReady(page);
	await page.getByTestId('stock-add').click();
	const sheet = page.getByTestId('stock-sheet');
	await sheet.getByTestId('stock-title').fill(title);
	await sheet.getByTestId('stock-save').click();
	await expect(sheet).toBeHidden();
	await page
		.getByTestId('stock-item')
		.filter({ hasText: title })
		.getByTestId('stock-item-edit')
		.click();
	const field = sheet.getByTestId('stock-title');
	await field.fill(`${title} with a long tail`);

	await sessionEnds(context);
	await sheet.getByTestId('stock-save').click();

	const notice = page.getByTestId('toast-notice').filter({ hasText: 'Not saved' });
	await expect(notice).toHaveText(/Not saved: you are signed out\./);
	await expect(field).toHaveValue(`${title} with a long tail`);
	await fitsEverySize(page);

	// The click fails on a notice behind the backdrop, where `toBeVisible` would pass.
	const opened = context.waitForEvent('page');
	await notice.getByRole('link', { name: 'Sign in' }).click();
	const tab = await opened;
	await tab.getByRole('button', { name: 'Sign in as demo user' }).click();
	await expect(tab.getByRole('heading', { name: 'What happened?' })).toBeVisible();
	await tab.close();

	await sheet.getByTestId('stock-save').click();
	await expect(sheet).toBeHidden();
	// The notice outlives the sheet, so it has to leave the closed dialog.
	await expect(notice.getByRole('link', { name: 'Sign in' })).toBeVisible();
	await expect(
		page.getByTestId('stock-item').filter({ hasText: `${title} with a long tail` })
	).toHaveCount(1);
});
