import { expect, test, type Page, type Route } from './test';
import { appReady, signIn } from './app';
import { expectFitsWidth } from './width';

// *Use our form* under a stock item's description (docs/dev/02 §2.28.17), against the scripted
// stand-in, which keeps a text's first sentence. Names are the run's own.

const PHONE = { width: 390, height: 844 } as const;
const FIRST = 'A game of cards.';
const BOTH = `${FIRST} Everybody will love it!`;

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

const cardOf = (page: Page, title: string) =>
	page.getByTestId('stock-item').filter({ hasText: title });

const isRewrite = (url: string) => url.endsWith('/gifts/stock?/uniform');

function formOf(page: Page) {
	const sheet = page.getByTestId('stock-sheet');
	return {
		sheet,
		title: sheet.getByTestId('stock-title'),
		field: sheet.getByTestId('stock-description'),
		mark: sheet.getByTestId('stock-description-mark'),
		button: sheet.getByTestId('stock-uniform'),
		note: sheet.getByTestId('stock-uniform-note'),
		save: sheet.getByTestId('stock-save')
	};
}

async function openAddForm(page: Page) {
	await page.setViewportSize(PHONE);
	await signIn(page);
	await page.goto('/gifts/stock');
	await appReady(page);
	await page.getByTestId('stock-add-fab').click();
	return formOf(page);
}

/** Where the field's surroundings stand; they may not move with any answer. */
async function places({ field, button, save }: ReturnType<typeof formOf>) {
	const boxes = await Promise.all([field, button, save].map((part) => part.boundingBox()));
	return boxes.map((box) => [box!.x, box!.y, box!.width, box!.height]);
}

test('a description is rewritten, taken back, rewritten again without a call, and saved', async ({
	page
}) => {
	const form = await openAddForm(page);
	const { sheet, title, field, mark, button, note, save } = form;
	let calls = 0;
	page.on('request', (request) => {
		if (isRewrite(request.url())) calls += 1;
	});
	const name = `Cards ${runLetters()}`;
	await title.fill(name);
	await expect(button).toHaveText('Use our form');
	await expect(button).toBeDisabled();
	await expect(note).toHaveText('The text stays on this Stella.');

	await field.fill(BOTH);
	await button.scrollIntoViewIfNeeded();
	const atRest = await places(form);
	await button.click();
	await expect(field).toHaveValue(FIRST);
	await expect(mark).toHaveText('from the assistant');
	await expect(note).toHaveText('Rewritten. Check the text.');
	await expect(button).toHaveText('Back to original');
	expect(await places(form)).toEqual(atRest);
	await expectFitsWidth(page);

	await button.click();
	await expect(field).toHaveValue(BOTH);
	await expect(mark).toHaveText('');
	await expect(note).toHaveText('Your text is back.');
	expect(calls).toBe(1);

	await button.click();
	await expect(field).toHaveValue(FIRST);
	await expect(mark).toHaveText('from the assistant');
	expect(calls).toBe(1);

	await save.click();
	await expect(sheet).toBeHidden();
	await cardOf(page, name).getByTestId('stock-item-edit').click();
	await expect(field).toHaveValue(FIRST);
	// The changing form has the same row, and nothing of the rewrite before.
	await expect(button).toHaveText('Use our form');
	await expect(note).toHaveText('The text stays on this Stella.');
	await expect(mark).toHaveText('');
});

test('an answer that is refused or too slow leaves the text, and no connection closes the button', async ({
	page,
	context
}) => {
	const form = await openAddForm(page);
	const { field, button, note } = form;
	for (const [cue, said] of [
		['[demo: nonsense]', 'No usable answer. Your text stays.'],
		['[demo: too slow]', 'Too slow. Your text stays.']
	]) {
		const text = `${BOTH} ${cue}`;
		await field.fill(text);
		await button.scrollIntoViewIfNeeded();
		const atRest = await places(form);
		await button.click();
		await expect(note).toHaveText(said!);
		await expect(field).toHaveValue(text);
		await expect(button).toHaveText('Use our form');
		expect(await places(form)).toEqual(atRest);
	}

	await context.setOffline(true);
	await expect(note).toHaveText('Needs a connection.');
	await expect(button).toBeDisabled();
	await context.setOffline(false);
	await expect(button).toBeEnabled();
});

test('a running call can be cancelled, and saving does not wait for it', async ({ page }) => {
	const form = await openAddForm(page);
	const { sheet, title, field, button, note, save } = form;
	// Held in the browser, so the call runs for exactly as long as the test wants.
	await page.route(
		(url) => isRewrite(url.href),
		() => {}
	);
	const name = `Kite ${runLetters()}`;
	await field.fill(BOTH);
	await button.click();
	await expect(note).toHaveText('The assistant is writing …');
	await expect(button).toHaveText('Cancel');
	const cancelled = page.waitForEvent('requestfailed', (request) => isRewrite(request.url()));
	await button.click();
	await cancelled;
	await expect(button).toHaveText('Use our form');
	await expect(field).toHaveValue(BOTH);

	await button.click();
	await expect(button).toHaveText('Cancel');
	const dropped = page.waitForEvent('requestfailed', (request) => isRewrite(request.url()));
	await title.fill(name);
	await save.click();
	await expect(sheet).toBeHidden();
	await dropped;
	await cardOf(page, name).getByTestId('stock-item-edit').click();
	await expect(field).toHaveValue(BOTH);
});

/** A valid EAN-13 no other attempt shares, which the demo source does not know. */
function runCode(): string {
	const digits = [2, 9, ...crypto.getRandomValues(new Uint8Array(10))].map((n) => n % 10);
	const sum = digits.reduce((total, digit, i) => total + digit * (i % 2 === 0 ? 1 : 3), 0);
	return `${digits.join('')}${(10 - (sum % 10)) % 10}`;
}

test('an answer for a changed text is dropped, and a box already in stock ends the call', async ({
	page
}) => {
	const form = await openAddForm(page);
	const { sheet, title, field, button, note, save } = form;
	const code = runCode();
	const codeField = sheet.getByTestId('stock-code');
	await codeField.fill(code);
	await title.fill(`Puzzle ${runLetters()}`);
	await save.click();
	await expect(sheet).toBeHidden();
	await page.getByTestId('stock-add-fab').click();

	// Held in the browser until the test lets it go.
	let hold: (route: Route) => void = () => {};
	const held = new Promise<Route>((resolve) => (hold = resolve));
	await page.route(
		(url) => isRewrite(url.href),
		(route) => hold(route)
	);
	await field.fill(BOTH);
	await button.click();
	const route = await held;
	const typed = `${BOTH} Mine.`;
	await field.fill(typed);
	await route.continue();
	await expect(note).toHaveText('Text changed. Nothing replaced.');
	await expect(field).toHaveValue(typed);

	const asked = page.waitForRequest((request) => isRewrite(request.url()));
	await button.click();
	await asked;
	const dropped = page.waitForEvent('requestfailed', (request) => isRewrite(request.url()));
	await codeField.fill(code);
	await dropped;
	await expect(field).toBeDisabled();
	await expect(button).toHaveText('Use our form');
	await expect(button).toBeDisabled();
});
