import { expect, test, type Page } from './test';
import { appReady, mention } from './app';
import { REPORT_REACHABILITY } from '../src/lib/pwa/reachability';
import { expectFitsWidth } from './width';

// One field for writing, changing and asking (docs/dev/02 §2.28.8, its lookups §2.28.9) against the scripted stand-in (`STELLA_ASSISTANT_DEMO`); a question writes nothing.

const PIXEL_9_PRO = { width: 412, height: 915 };
const QUESTION = 'What about Noah?';
const CHANGE = 'Sandra wünscht sich ein Klavier.';
const PLAIN = 'Built a snowman with Leo';

const field = (page: Page) => page.getByLabel('What happened?');
const answer = (page: Page) => page.getByTestId('ask-answer');
const status = (page: Page) => page.getByTestId('sort-status');
const proposals = (page: Page) => page.getByTestId('composer-proposals');
const continueButton = (page: Page) => page.getByTestId('sort-it-out');
const saveMoment = (page: Page) => page.getByRole('button', { name: 'Save as a moment' });

/** Six letters no other attempt shares; none of them can spell a date cue the stand-in reads. */
function runLetters(): string {
	return Array.from(
		crypto.getRandomValues(new Uint8Array(6)),
		(byte) => 'fghjkmpqrvxz'[byte % 12]
	).join('');
}

/** Writes a question in the one field, continues and waits for the answer. */
async function askNoah(page: Page): Promise<void> {
	await field(page).fill(QUESTION);
	await continueButton(page).click();
	await expect(answer(page)).toBeVisible();
}

/** The answer names Noah, links his page first and says the lookup it ran. */
async function expectNoahAnswered(page: Page): Promise<void> {
	await expect(answer(page)).toContainText('Noah Brunner');
	const first = answer(page).getByTestId('ask-sources').getByRole('link').first();
	await expect(first).toContainText('Noah Brunner');
	await expect(first).toHaveAttribute('href', /^\/contacts\/[^/#?]+$/);
	await expect(answer(page).getByTestId('ask-looked-up')).toHaveText('Looked up: Noah');
}

const reportReach = (page: Page, reachable: boolean) =>
	page.evaluate(
		(data) => {
			navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data }));
		},
		{ type: REPORT_REACHABILITY, reachable }
	);

test('a question in the one field is answered from the records, each source a link, and the text stays', async ({
	page
}) => {
	await page.goto('/');
	await appReady(page);
	await askNoah(page);
	await expectNoahAnswered(page);
	await expect(field(page)).toHaveValue(QUESTION);
	await expect(proposals(page)).toHaveCount(0);

	const first = answer(page).getByTestId('ask-sources').getByRole('link').first();
	const href = await first.getAttribute('href');
	await first.click();
	await expect(page).toHaveURL(new RegExp(`${href}$`));
	await expect(page.getByRole('heading', { level: 1, name: 'Noah Brunner' })).toBeVisible();
});

test('there are no Moment and Ask tabs, and the buttons are Continue and Save as a moment', async ({
	page
}) => {
	await page.goto('/');
	await appReady(page);
	await expect(page.getByRole('tablist', { name: 'What to do' })).toHaveCount(0);
	await mention(page, 'Noah', /Noah Brunner/);
	await field(page).pressSequentially(' built a snowman');
	await expect(continueButton(page)).toHaveText(/Continue/);
	await expect(saveMoment(page)).toBeEnabled();
});

test('the answer reads as the member: another member’s private note stays out', async ({
	page
}) => {
	await page.goto('/');
	await appReady(page);
	await askNoah(page);
	const sources = answer(page).getByTestId('ask-sources');
	await expect(sources).toContainText('Noah steht neu im Tor');
	await expect(sources).not.toContainText('Vulkane');
});

test('a present in the stock is found: its source shows the stock icon and no person, and opens Gift stock', async ({
	page
}) => {
	// The stand-in looks the longest word up, so it has to be the item's alone.
	const word = `kaleidoscope${runLetters()}`;
	const title = `Toy ${word}`;
	await page.goto('/gifts/stock?add');
	await appReady(page);
	const sheet = page.getByTestId('stock-sheet');
	await sheet.getByTestId('stock-title').fill(title);
	await sheet.getByTestId('stock-save').click();
	await expect(sheet).toBeHidden();

	await page.goto('/');
	await appReady(page);
	await field(page).fill(`Is there a ${word}?`);
	await continueButton(page).click();

	const source = answer(page).getByTestId('ask-sources').getByRole('link');
	// The whole text: a person would follow the title after a middle dot.
	await expect(source).toHaveText(title);
	await expect(source.locator('svg.lucide-package')).toBeVisible();
	await source.click();
	await expect(page).toHaveURL(/\/gifts\/stock$/);
	await expect(page.getByTestId('stock-item').filter({ hasText: title })).toBeVisible();
});

test('a change goes to the preview, which can be answered as a question instead, and back', async ({
	page
}) => {
	await page.goto('/');
	await appReady(page);
	await field(page).fill(CHANGE);
	await continueButton(page).click();
	await expect(proposals(page)).toBeVisible();
	await expect(answer(page)).toHaveCount(0);

	await page.getByTestId('answer-as-question').click();
	await expect(answer(page)).toBeVisible();
	await expect(proposals(page)).toHaveCount(0);
	await expect(field(page)).toHaveValue(CHANGE);

	await continueButton(page).click();
	await expect(proposals(page)).toBeVisible();
	await expect(answer(page)).toHaveCount(0);
	await expect(field(page)).toHaveValue(CHANGE);
});

test('a plain text says there is nothing to change and keeps the moment', async ({ page }) => {
	await page.goto('/');
	await appReady(page);
	await mention(page, 'Noah', /Noah Brunner/);
	await field(page).pressSequentially(` ${PLAIN}`);
	const text = await field(page).inputValue();
	await continueButton(page).click();
	await expect(proposals(page)).toContainText('There is nothing to change here.');
	await expect(page.getByTestId('proposal-moment')).toBeChecked();
	await expect(page.getByTestId('proposal-moment-row')).toContainText(
		'The text is kept as a moment with Noah.'
	);
	await expect(field(page)).toHaveValue(text);
	await expect(saveMoment(page)).toHaveCount(0);
	await page.getByRole('button', { name: /^Save(?! as a moment)/ }).click();
	await expect(page.getByTestId('toasts').getByText('Moment saved', { exact: true })).toBeVisible();
	await expect(field(page)).toHaveValue('');
});

test('the answer carries Save as a moment, which keeps the question as a moment', async ({
	page
}) => {
	await page.goto('/');
	await appReady(page);
	await mention(page, 'Noah', /Noah Brunner/);
	await field(page).pressSequentially(' what is new?');
	await continueButton(page).click();
	await expect(answer(page)).toBeVisible();
	await answer(page).getByRole('button', { name: 'Save as a moment' }).click();
	await expect(page.getByTestId('toasts').getByText('Moment saved', { exact: true })).toBeVisible();
	await expect(field(page)).toHaveValue('');
	await expect(answer(page)).toHaveCount(0);
});

test('Ctrl+Enter continues with the assistant', async ({ page }) => {
	await page.goto('/');
	await appReady(page);
	await field(page).fill(QUESTION);
	await field(page).press('ControlOrMeta+Enter');
	await expect(answer(page)).toBeVisible();
	await expect(field(page)).toHaveValue(QUESTION);
});

test('closing the answer keeps the text', async ({ page }) => {
	await page.goto('/');
	await appReady(page);
	await askNoah(page);
	await answer(page).getByRole('button', { name: 'Close the answer' }).click();
	await expect(answer(page)).toHaveCount(0);
	await expect(field(page)).toHaveValue(QUESTION);
});

test('the palette hands a typed question to the field, which asks at once without the reading', async ({
	page
}) => {
	const readings: string[] = [];
	page.on('request', (request) => {
		if (request.url().endsWith('?/sortItOut')) readings.push(request.url());
	});
	await page.goto('/contacts');
	await appReady(page);
	await page.keyboard.press('ControlOrMeta+k');
	const palette = page.getByRole('dialog', { name: 'Jump to' });
	await page.getByRole('combobox', { name: 'Find a person or anything written' }).fill(QUESTION);
	await palette.getByRole('option', { name: `Ask Stella: “${QUESTION}”` }).click();

	await expect(page).toHaveURL(/\/\?compose&ask=What%20about%20Noah%3F$/);
	await expect(field(page)).toHaveValue(QUESTION);
	await expectNoahAnswered(page);
	expect(readings).toEqual([]);
});

test('out of reach, Continue is off with its reason and Save as a moment still works', async ({
	page
}) => {
	await page.goto('/');
	await appReady(page);
	await mention(page, 'Noah', /Noah Brunner/);
	await field(page).pressSequentially(' built a snowman');
	const text = await field(page).inputValue();
	await reportReach(page, false);
	await expect(continueButton(page)).toBeDisabled();
	await expect(continueButton(page)).toHaveText(/Needs a connection/);
	await expect(saveMoment(page)).toBeEnabled();
	await expect(field(page)).toHaveValue(text);
});

test('when the reading works and Ask fails, Try again repeats only Ask and the text stays', async ({
	page
}) => {
	let readings = 0;
	let asks = 0;
	await page.route(
		(url) => url.search === '?/sortItOut',
		async (route) => {
			readings++;
			await route.continue();
		}
	);
	await page.route(
		(url) => url.search === '?/ask',
		async (route) => {
			asks++;
			if (asks === 1) return route.abort('failed');
			await route.continue();
		}
	);
	await page.goto('/');
	await appReady(page);
	await field(page).fill(QUESTION);
	await continueButton(page).click();

	const failed = page.getByTestId('sort-failed');
	await expect(failed.getByRole('alert')).toHaveText('Asking didn’t work. Try again.');
	await expect(field(page)).toHaveValue(QUESTION);
	await failed.getByRole('button', { name: 'Try again' }).click();
	await expect(answer(page)).toBeVisible();
	expect(readings).toBe(1);
	expect(asks).toBe(2);
});

test('for a question the slow line starts afresh when Ask begins, and Cancel aborts Ask', async ({
	page
}) => {
	await page.clock.install();
	let releaseReading = () => {};
	const reading = new Promise<void>((resolve) => (releaseReading = resolve));
	await page.route(
		(url) => url.search === '?/sortItOut',
		async (route) => {
			await reading;
			await route.continue();
		}
	);
	let askBegun = () => {};
	const asking = new Promise<void>((resolve) => (askBegun = resolve));
	let releaseAsk = () => {};
	const askHeld = new Promise<void>((resolve) => (releaseAsk = resolve));
	await page.route(
		(url) => url.search === '?/ask',
		async (route) => {
			askBegun();
			await askHeld;
			await route.continue().catch(() => {});
		}
	);
	await page.goto('/');
	await appReady(page);
	await field(page).fill(QUESTION);
	await continueButton(page).click();

	await expect(status(page)).toBeVisible();
	await page.clock.runFor(4000);
	await expect(status(page)).not.toContainText('taking longer');
	releaseReading();
	await asking;
	await expect(status(page)).toHaveText(/Stella is looking it up\./);
	// Six seconds since the reading began, two since Ask began: not yet slow.
	await page.clock.runFor(2000);
	await expect(status(page)).not.toContainText('taking longer');
	await page.clock.runFor(3000);
	await expect(status(page)).toContainText(
		'This is taking longer than usual. Stella gives up after 60 seconds.'
	);
	const aborted = page.waitForEvent('requestfailed', (r) => r.url().endsWith('?/ask'));
	await status(page).getByRole('button', { name: 'Stop waiting for the assistant' }).click();
	await aborted;
	await expect(status(page)).toHaveCount(0);
	await expect(field(page)).toHaveValue(QUESTION);
	await expect(continueButton(page)).toBeEnabled();
	releaseAsk();
});

test('asking from the preview while a newer reading is in flight cancels that reading', async ({
	page
}) => {
	let readings = 0;
	let releaseSecond = () => {};
	const second = new Promise<void>((resolve) => (releaseSecond = resolve));
	await page.route(
		(url) => url.search === '?/sortItOut',
		async (route) => {
			if (++readings === 2) await second;
			await route.continue().catch(() => {});
		}
	);
	await page.goto('/');
	await appReady(page);
	await field(page).fill(CHANGE);
	await continueButton(page).click();
	await expect(proposals(page)).toBeVisible();

	const edited = `${CHANGE} Er spielt jeden Tag.`;
	await field(page).fill(edited);
	await continueButton(page).click();
	await expect.poll(() => readings).toBe(2);
	const aborted = page.waitForEvent('requestfailed', (r) => r.url().endsWith('?/sortItOut'));
	await page.getByRole('button', { name: 'Answer it as a question' }).click();
	await aborted;
	releaseSecond();
	await expect(answer(page)).toBeVisible();
	await expect(proposals(page)).toHaveCount(0);
	await expect(field(page)).toHaveValue(edited);
});

test('a palette question cancels a reading in flight', async ({ page }) => {
	let releaseReading = () => {};
	const reading = new Promise<void>((resolve) => (releaseReading = resolve));
	await page.route(
		(url) => url.search === '?/sortItOut',
		async (route) => {
			await reading;
			await route.continue().catch(() => {});
		}
	);
	await page.goto('/');
	await appReady(page);
	await field(page).fill(CHANGE);
	await continueButton(page).click();
	await expect(status(page)).toBeVisible();

	const aborted = page.waitForEvent('requestfailed', (r) => r.url().endsWith('?/sortItOut'));
	await page.keyboard.press('ControlOrMeta+k');
	const palette = page.getByRole('dialog', { name: 'Jump to' });
	await page.getByRole('combobox', { name: 'Find a person or anything written' }).fill(QUESTION);
	await palette.getByRole('option', { name: `Ask Stella: “${QUESTION}”` }).click();
	await aborted;
	await expectNoahAnswered(page);
	await expect(field(page)).toHaveValue(QUESTION);
	await expect(proposals(page)).toHaveCount(0);
	releaseReading();
});

test('a question still waiting when the layout switches is answered after the switch', async ({
	page
}) => {
	let releaseAsk = () => {};
	const held = new Promise<void>((resolve) => (releaseAsk = resolve));
	let askBegun = () => {};
	const asking = new Promise<void>((resolve) => (askBegun = resolve));
	await page.route(
		(url) => url.search === '?/ask',
		async (route) => {
			askBegun();
			await held;
			await route.continue();
		}
	);
	await page.setViewportSize({ width: 1194, height: 834 });
	await page.goto('/');
	await appReady(page);
	await field(page).fill(QUESTION);
	await continueButton(page).click();
	await asking;

	await page.setViewportSize({ width: 390, height: 844 });
	const sheet = page.getByTestId('compose-sheet');
	await expect(sheet.getByLabel('What happened?')).toHaveValue(QUESTION);
	releaseAsk();
	await expect(sheet.getByTestId('ask-answer')).toContainText('Noah Brunner');
});

for (const viewport of [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
]) {
	test.describe(`at ${viewport.width} px`, () => {
		test.use({ viewport, hasTouch: true });

		test('the answer fits the width', async ({ page }) => {
			await page.goto('/');
			await appReady(page);
			if (viewport.width < 768)
				await page.locator('nav').getByRole('link', { name: 'Write a moment' }).click();
			await askNoah(page);
			await expectFitsWidth(page);
		});
	});
}

test.describe('on a phone', () => {
	test.use({ viewport: PIXEL_9_PRO, hasTouch: true });

	test('the sheet shows the answer under the question', async ({ page }) => {
		await page.goto('/');
		await appReady(page);
		await page.locator('nav').getByRole('link', { name: 'Write a moment' }).click();
		const sheet = page.getByTestId('compose-sheet');
		await expect(sheet).toBeVisible();
		await askNoah(page);
		await expect(sheet.getByTestId('ask-answer')).toBeVisible();
		await expectNoahAnswered(page);

		// Taller than a short screen, the sheet scrolls, to the answer's end and to its bar.
		await page.setViewportSize({ width: PIXEL_9_PRO.width, height: 360 });
		for (const target of [sheet.getByTestId('ask-looked-up'), continueButton(page)]) {
			await target.scrollIntoViewIfNeeded();
			await expect(target).toBeInViewport({ ratio: 1 });
		}
	});
});
