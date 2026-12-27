import { expect, FIXED_NOW, test, type Locator, type Page } from './test';
import { addPerson, appReady, signIn } from './app';
import { atPhoneLooks, expectFitsWidth, FITTED_SIZES } from './width';
import { LOCALE_COOKIE } from '../src/lib/i18n/locales';
import { REPORT_REACHABILITY } from '../src/lib/pwa/reachability';
import { UNDO_WINDOW_MS } from '../src/lib/undo/pending-removals';

// A saved, changed, kept or deleted moment is taken back from its toast (docs/dev/02 §2.23); the page's clock is under the test's hand, so only `runFor` ends the window.

test.use({ shiftedDate: false });

function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

const toast = (page: Page) => page.getByTestId('toast-undo');
const undone = (page: Page) => page.getByTestId('toast-notice');
const story = (page: Page, text: string) => page.locator('[data-story-item]', { hasText: text });
const storyField = (page: Page) => page.getByTestId('story-composer').getByRole('textbox').first();
const editor = (page: Page) => page.getByTestId('journal-entry-editor');

const holdClock = async (page: Page) =>
	page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);

const reportReach = (page: Page, reachable: boolean) =>
	page.evaluate(
		(data) => {
			navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data }));
		},
		{ type: REPORT_REACHABILITY, reachable }
	);

/** A new person's page, with the clock held. */
async function onNewPerson(page: Page): Promise<string> {
	const letters = runLetters();
	await addPerson(page, 'Undine', `Ruckholt${letters}`);
	await holdClock(page);
	return letters;
}

/** Writes a moment on the person's page. */
async function saveInStory(page: Page, text: string): Promise<void> {
	await page
		.getByTestId('identity-actions')
		.getByRole('link', { name: /^(Write a moment|Moment festhalten)$/ })
		.click();
	await expect(storyField(page)).toBeFocused();
	await storyField(page).fill(text);
	await page
		.getByTestId('story-composer')
		.getByRole('button', { name: /^(Save|Speichern)/ })
		.click();
	await expect(story(page, text)).toHaveCount(1);
}

async function changeTo(page: Page, from: string, to: string): Promise<void> {
	await story(page, from).getByRole('button', { name: 'Edit moment' }).click();
	await editor(page).getByRole('textbox', { name: 'Moment' }).fill(to);
	await editor(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(editor(page)).toHaveCount(0);
	await expect(story(page, to)).toHaveCount(1);
}

test.beforeEach(async ({ page }) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
});

test('Undo on Home takes a saved moment back and puts its text into the field', async ({
	page
}) => {
	const text = `Ruderboot geliehen ${runLetters()}`;
	const field = page.getByLabel('What happened?');
	await holdClock(page);
	await field.pressSequentially(`${text} with @Lena`);
	await page.getByRole('option', { name: /Lena Brunner/ }).click();
	const typed = await field.inputValue();
	await page.getByRole('button', { name: /^Save/ }).click();
	const row = page.locator('article', { hasText: text });
	await expect(row).toHaveCount(1);
	await expect(field).toHaveValue('');
	await expect(toast(page)).toContainText('Moment saved');
	await expect(toast(page).getByRole('link', { name: 'Show' })).toHaveAttribute(
		'href',
		`#${await row.getAttribute('id')}`
	);

	// Started since: it stays, below what comes back.
	await field.pressSequentially('And then');
	const undo = toast(page).getByRole('button', { name: 'Undo' });
	await undo.focus();
	await undo.press('Enter');
	await expect(undone(page)).toHaveText('Undone');
	await expect(undone(page).getByRole('button')).toHaveCount(0);
	await expect(row).toHaveCount(0);
	await expect(field).toHaveValue(`${typed}\n\nAnd then`);
	await expect(field).toBeFocused();
	await page.reload();
	await appReady(page);
	await expect(page.locator('article', { hasText: text })).toHaveCount(0);

	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	await expect(undone(page)).toHaveCount(0);
});

test('after the window the toast is gone and the moment stays', async ({ page }) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Kastanien ${letters}`);
	await expect(toast(page)).toContainText('Moment saved');
	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	await expect(toast(page)).toHaveCount(0);
	await page.reload();
	await expect(story(page, `Kastanien ${letters}`)).toHaveCount(1);
});

test('on a person’s page the composer opens again with the text of the save taken back', async ({
	page
}) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Drachen ${letters}`);
	await toast(page).getByRole('button', { name: 'Undo' }).click();
	await expect(undone(page)).toHaveText('Undone');
	await expect(story(page, `Drachen ${letters}`)).toHaveCount(0);
	await expect(storyField(page)).toHaveValue(`Drachen ${letters}`);
	await expect(storyField(page)).toBeFocused();
});

test('Undo after an edit brings the old text back, also after a reload', async ({ page }) => {
	const letters = await onNewPerson(page);
	const [old, fresh] = [`Seilbahn alt ${letters}`, `Seilbahn neu ${letters}`];
	await saveInStory(page, old);
	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	await changeTo(page, old, fresh);
	await expect(toast(page)).toContainText('Changes saved');
	await expect(toast(page).getByRole('link')).toHaveCount(0);

	const undo = toast(page).getByRole('button', { name: 'Undo' });
	await undo.focus();
	await undo.press('Enter');
	await expect(undone(page)).toHaveText('Undone');
	await expect(story(page, old)).toHaveCount(1);
	await expect(story(page, fresh)).toHaveCount(0);
	await expect(story(page, old)).toBeFocused();
	await page.reload();
	await expect(story(page, old)).toHaveCount(1);
});

test('a deleted moment comes back with its toast, and the reader stands on its row', async ({
	page
}) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Pilze ${letters}`);
	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	await story(page, `Pilze ${letters}`).getByRole('button', { name: 'Remove moment' }).click();
	await expect(story(page, `Pilze ${letters}`)).toHaveCount(0);
	await toast(page).getByRole('button', { name: 'Undo' }).click();
	await expect(story(page, `Pilze ${letters}`)).toBeFocused();
});

test('a moment changed again since stays as it is, and the toast says so', async ({ page }) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Zelt eins ${letters}`);
	await changeTo(page, `Zelt eins ${letters}`, `Zelt zwei ${letters}`);
	await toast(page)
		.filter({ hasText: 'Moment saved' })
		.getByRole('button', { name: 'Undo' })
		.click();
	await expect(undone(page)).toHaveText('That could not be undone.');
	await expect(story(page, `Zelt zwei ${letters}`)).toHaveCount(1);
	await expect(page.getByTestId('story-composer')).toHaveCount(0);
});

test('Undo waits for the connection, and says so', async ({ page }) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Leiter ${letters}`);
	const undo = toast(page).getByRole('button', { name: 'Undo' });
	await expect(undo).toBeEnabled();
	await reportReach(page, false);
	await expect(undo).toBeDisabled();
	await expect(undo).toHaveAttribute('title', 'Undo needs a connection.');
	await reportReach(page, true);
	await expect(undo).toBeEnabled();
	await expect(undo).not.toHaveAttribute('title', /./);
});

test('a moment kept on the device is taken back from there and never sent', async ({
	page,
	context
}) => {
	const text = `Regentonne ${runLetters()}`;
	const field = page.getByLabel('What happened?');
	await holdClock(page);
	await context.setOffline(true);
	await field.pressSequentially(`${text} with @Lena`);
	await page.getByRole('option', { name: /Lena Brunner/ }).click();
	await page.getByRole('button', { name: /^Save/ }).click();
	const outbox = page.getByTestId('outbox');
	await expect(outbox).toContainText(text);
	await expect(toast(page)).toContainText(
		'Kept on this device. It is sent when you are back online.'
	);
	await toast(page).getByRole('button', { name: 'Undo' }).click();
	await expect(undone(page)).toHaveText('Undone');
	await expect(outbox).toHaveCount(0);
	await expect(field).toHaveValue(new RegExp(text));
	await expect(field).toBeFocused();
	await context.setOffline(false);
	await page.reload();
	await appReady(page);
	await expect(page.locator('article', { hasText: text })).toHaveCount(0);
});

const MIN_HIT = 44;

/** Height a finger can hit: the control's box, or the square its `::after` reaches. */
const hitHeight = (control: Locator) =>
	control.evaluate((el) => {
		const after = Number.parseFloat(getComputedStyle(el, '::after').height) || 0;
		return Math.max(el.getBoundingClientRect().height, after);
	});

async function expectButtonsInside(page: Page): Promise<void> {
	const box = (await toast(page).boundingBox())!;
	const controls = await toast(page).locator('button, a').all();
	expect(controls).toHaveLength(2);
	for (const control of controls) {
		const own = (await control.boundingBox())!;
		expect(own.x).toBeGreaterThanOrEqual(box.x);
		expect(own.x + own.width).toBeLessThanOrEqual(box.x + box.width);
		expect(own.y).toBeGreaterThanOrEqual(box.y);
		expect(own.y + own.height).toBeLessThanOrEqual(box.y + box.height);
		expect(await hitHeight(control)).toBeGreaterThanOrEqual(MIN_HIT);
	}
}

const LANGUAGES = [
	{ language: 'English', heading: /^Settings$/, says: 'Moment saved' },
	{ language: 'Deutsch', heading: /^Einstellungen$/, says: 'Moment gespeichert' }
] as const;

test.describe('on a phone', () => {
	test.use({ hasTouch: true, isMobile: true, viewport: { width: 412, height: 915 } });

	const choose = async (page: Page, language: string, heading: RegExp) => {
		await page.goto('/settings');
		await page.getByRole('button', { name: language }).click();
		await expect(page.getByRole('heading', { name: heading })).toBeVisible();
	};

	test.afterEach(async ({ page, context }) => {
		await choose(page, 'English', /^Settings$/);
		await context.clearCookies({ name: LOCALE_COOKIE });
	});

	for (const { language, heading, says } of LANGUAGES) {
		test(`the toast with Undo and Show fits: ${language}`, async ({ page }) => {
			const letters = runLetters();
			await addPerson(page, 'Undine', `Ruckholt${letters}`);
			const url = page.url();
			await choose(page, language, heading);
			await page.goto(url);
			// `appReady` for either language.
			await expect(
				page
					.getByTestId('top-bar')
					.getByRole('button', { name: /^(Search|Suche)$/, includeHidden: true })
			).toBeEnabled();
			await holdClock(page);
			await saveInStory(page, `Laterne ${letters}`);
			await expect(toast(page)).toContainText(says);
			await atPhoneLooks(page, async () => expectButtonsInside(page));
			for (const size of FITTED_SIZES) {
				await page.setViewportSize(size);
				await expectButtonsInside(page);
				await expectFitsWidth(page);
			}
		});
	}

	test('Undo opens the sheet again with the text, and the page fits', async ({ page }) => {
		const text = `Muscheln ${runLetters()}`;
		await holdClock(page);
		await page.locator('nav').getByRole('link', { name: 'Write a moment' }).click();
		const sheet = page.getByTestId('compose-sheet');
		const field = page.getByLabel('What happened?');
		await field.pressSequentially(`${text} with @Lena`);
		await page.getByRole('option', { name: /Lena Brunner/ }).click();
		await page.getByRole('button', { name: /^Save/ }).click();
		await expect(sheet).toHaveCount(0);
		for (const size of FITTED_SIZES) {
			await page.setViewportSize(size);
			await expect(toast(page)).toContainText('Moment saved');
			await expectFitsWidth(page);
		}
		await page.setViewportSize({ width: 412, height: 915 });
		await toast(page).getByRole('button', { name: 'Undo' }).click();
		await expect(sheet).toBeVisible();
		await expect(field).toHaveValue(new RegExp(text));
		await expect(field).toBeFocused();
		await expect(page.locator('article', { hasText: text })).toHaveCount(0);
	});
});
