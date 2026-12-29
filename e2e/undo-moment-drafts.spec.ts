import { readFileSync } from 'node:fs';
import { expect, FIXED_NOW, test, type Page } from './test';
import { addPerson, appReady, nextTurnedAway, pickPerson, signIn } from './app';
import {
	editor,
	follow,
	holdClock,
	onNewPerson,
	runLetters,
	saveInStory,
	story,
	storyField,
	toast,
	undone
} from './moment-toast';

// Where the text, the pictures and the focus are after *Undo* on a moment's toast (docs/dev/02 §2.23).

test.use({ shiftedDate: false });

const COMMANDS = '**/api/commands';
const PICTURE = readFileSync('e2e/fixtures/monica-photos/photos/ottilie-avatar.png');

const homeField = (page: Page) => page.getByLabel('What happened?');
const save = (page: Page) => page.getByRole('button', { name: /^Save/ });
const undoOf = (page: Page, says: string) =>
	toast(page).filter({ hasText: says }).first().getByRole('button', { name: 'Undo' });
const composer = (page: Page) => page.getByTestId('story-composer');

async function openStoryComposer(page: Page): Promise<void> {
	await page.getByTestId('identity-actions').getByRole('link', { name: 'Write a moment' }).click();
	await expect(storyField(page)).toBeFocused();
}

/** Holds what the page sends to Stella until the returned function is called. */
async function holdSends(page: Page): Promise<() => void> {
	let letGo = () => {};
	const held = new Promise<void>((resolve) => (letGo = resolve));
	await page.route(COMMANDS, async (route) => {
		await held;
		await route.continue();
	});
	return () => letGo();
}

/** Writes about Lena in Home's composer and returns what the field says. */
async function writeOnHome(page: Page, text: string): Promise<string> {
	await homeField(page).pressSequentially(`${text} with @Lena`);
	await page.getByRole('option', { name: /Lena Brunner/ }).click();
	return homeField(page).inputValue();
}

const homeRow = (page: Page, text: string) => page.locator('article', { hasText: text });

/** On Home: one moment saved and taken back while a second is still on its way. */
async function undoDuringSend(page: Page, first: string, second: string) {
	await holdClock(page);
	const back = await writeOnHome(page, first);
	await save(page).click();
	await expect(homeRow(page, first)).toHaveCount(1);
	await expect(homeField(page)).toHaveValue('');
	const sending = await writeOnHome(page, second);
	const letGo = await holdSends(page);
	const sent = page.waitForRequest(COMMANDS);
	await save(page).click();
	await sent;
	await undoOf(page, 'Moment saved').click();
	await expect(undone(page)).toHaveText('Undone');
	await expect(homeRow(page, first)).toHaveCount(0);
	return { back, sending, letGo };
}

/** Keeps a moment on the device from Home's composer. */
async function keepOnHome(page: Page, text: string): Promise<void> {
	await writeOnHome(page, text);
	await save(page).click();
	await expect(page.getByTestId('outbox')).toContainText(text);
}

test.beforeEach(async ({ page }) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
});

test('what was typed since stays below the text, also with the composer folded away', async ({
	page
}) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Eins ${letters}`);
	await openStoryComposer(page);
	await storyField(page).fill('Typed since');
	await page.locator('#section-story').getByRole('button', { name: 'Log contact' }).click();
	await expect(composer(page)).toHaveCount(0);
	await undoOf(page, 'Moment saved').click();
	await expect(storyField(page)).toHaveValue(`Eins ${letters}\n\nTyped since`);
	await expect(storyField(page)).toBeFocused();
});

test('a moment on its way is saved before the text of the one taken back opens', async ({
	page
}) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Erstes ${letters}`);
	await openStoryComposer(page);
	await storyField(page).fill(`Zweites ${letters}`);
	const letGo = await holdSends(page);
	const sent = page.waitForRequest(COMMANDS);
	await composer(page).getByRole('button', { name: /^Save/ }).click();
	await sent;
	await undoOf(page, 'Moment saved').click();
	await expect(undone(page)).toHaveText('Undone');
	await expect(storyField(page)).toHaveValue(`Zweites ${letters}`);
	letGo();
	await expect(story(page, `Zweites ${letters}`)).toHaveCount(1);
	await expect(storyField(page)).toHaveValue(`Erstes ${letters}`);
	await expect(storyField(page)).toBeFocused();
	await expect(story(page, `Erstes ${letters}`)).toHaveCount(0);
});

test('away from the person’s page the text opens in Home’s composer, about the same person', async ({
	page
}) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Fernrohr ${letters}`);
	await follow(page.getByRole('link', { name: 'People' }).first());
	await expect(page).toHaveURL(/\/contacts$/);
	await undoOf(page, 'Moment saved').click();
	await expect(homeField(page)).toHaveValue(`Fernrohr ${letters}`);
	await expect(homeField(page)).toBeFocused();
	await expect(page.getByText(`Goes to Undine Ruckholt${letters}’s journal`)).toBeVisible();
});

test('on Home a moment on its way is saved before the text of the one taken back opens', async ({
	page
}) => {
	const letters = runLetters();
	const second = `Zweites ${letters}`;
	const { back, sending, letGo } = await undoDuringSend(page, `Erstes ${letters}`, second);
	await expect(homeField(page)).toHaveValue(sending);
	letGo();
	await expect(homeRow(page, second)).toHaveCount(1);
	await expect(homeField(page)).toHaveValue(back);
	await expect(homeField(page)).toBeFocused();
});

test('the text taken back is not lost when Home is left while a moment is on its way', async ({
	page
}) => {
	const letters = runLetters();
	const second = `Zweites ${letters}`;
	const { back, letGo } = await undoDuringSend(page, `Erstes ${letters}`, second);
	await follow(page.getByRole('link', { name: 'People' }).first());
	await expect(page).toHaveURL(/\/contacts$/);
	letGo();
	await expect(homeRow(page, second)).toHaveCount(1);
	await expect(homeField(page)).toHaveValue(back);
	await expect(homeField(page)).toBeFocused();
});

test('on Home a kept moment open for editing stays, and the text follows once that is done', async ({
	page,
	context
}) => {
	const letters = runLetters();
	await holdClock(page);
	await context.setOffline(true);
	await keepOnHome(page, `Harke ${letters}`);
	await keepOnHome(page, `Spaten ${letters}`);
	const outbox = page.getByTestId('outbox');
	await outbox
		.locator('article', { hasText: `Harke ${letters}` })
		.getByRole('button', { name: 'Edit' })
		.click();
	await expect(homeField(page)).toHaveValue(new RegExp(`Harke ${letters}`));
	await homeField(page).press('End');
	await homeField(page).pressSequentially(' changed');
	const edited = await homeField(page).inputValue();
	await toast(page).last().getByRole('button', { name: 'Undo' }).click();
	await expect(undone(page)).toHaveText('Undone');
	await expect(outbox).not.toContainText(`Spaten ${letters}`);
	await expect(homeField(page)).toHaveValue(edited);
	await save(page).click();
	await expect(homeField(page)).toHaveValue(new RegExp(`Spaten ${letters}`));
	await expect(homeField(page)).toBeFocused();
	await expect(outbox).toContainText(`Harke ${letters}`);
});

test('on a person’s page a kept moment open for editing stays, and the text follows', async ({
	page,
	context
}) => {
	const letters = await onNewPerson(page);
	const kept = page.getByTestId('kept-moments').locator('article');
	await context.setOffline(true);
	for (const text of [`Harke ${letters}`, `Spaten ${letters}`]) {
		await openStoryComposer(page);
		await storyField(page).fill(text);
		await composer(page).getByRole('button', { name: /^Save/ }).click();
		await expect(kept.filter({ hasText: text })).toHaveCount(1);
		await expect(composer(page)).toHaveCount(0);
	}
	await kept
		.filter({ hasText: `Harke ${letters}` })
		.getByRole('button', { name: 'Edit' })
		.click();
	await expect(storyField(page)).toHaveValue(`Harke ${letters}`);
	await storyField(page).fill(`Harke ${letters} changed`);
	await toast(page).last().getByRole('button', { name: 'Undo' }).click();
	await expect(undone(page)).toHaveText('Undone');
	await expect(kept.filter({ hasText: `Spaten ${letters}` })).toHaveCount(0);
	await expect(storyField(page)).toHaveValue(`Harke ${letters} changed`);
	await composer(page).getByRole('button', { name: 'Cancel' }).click();
	await expect(storyField(page)).toHaveValue(`Spaten ${letters}`);
	await expect(storyField(page)).toBeFocused();
	await expect(kept.filter({ hasText: `Harke ${letters}` })).toHaveCount(1);
});

/** Keeps two moments on the person's page, edits one and takes the other back, whose text then waits. */
async function undoWhileEditingOnPerson(page: Page, letters: string): Promise<void> {
	const kept = page.getByTestId('kept-moments').locator('article');
	await page.route(COMMANDS, (route) => route.abort());
	for (const text of [`Harke ${letters}`, `Spaten ${letters}`]) {
		await openStoryComposer(page);
		await storyField(page).fill(text);
		// Its *Edit* is away while the send is on its way.
		const turnedAway = nextTurnedAway(page);
		// From the keyboard: the card may still be gliding, and a press on *Save* would miss it.
		await storyField(page).press('ControlOrMeta+Enter');
		await turnedAway;
		await expect(kept.filter({ hasText: text })).toHaveAttribute('data-outbox-state', 'pending');
		await expect(composer(page)).toHaveCount(0);
	}
	await kept
		.filter({ hasText: `Harke ${letters}` })
		.getByRole('button', { name: 'Edit' })
		.click();
	await expect(storyField(page)).toHaveValue(`Harke ${letters}`);
	await toast(page).last().getByRole('button', { name: 'Undo' }).click();
	await expect(undone(page)).toHaveText('Undone');
	await expect(kept.filter({ hasText: `Spaten ${letters}` })).toHaveCount(0);
}

const homeLink = (page: Page) => page.getByRole('link', { name: 'Home' }).first();

test('the text waiting for a kept moment’s edit goes to Home when the person’s page is left', async ({
	page
}) => {
	const letters = await onNewPerson(page);
	await undoWhileEditingOnPerson(page, letters);
	await follow(homeLink(page));
	await expect(homeField(page)).toHaveValue(`Spaten ${letters}`);
});

test('leaving the person’s page with text waiting does not lead to Home', async ({ page }) => {
	const letters = await onNewPerson(page);
	await undoWhileEditingOnPerson(page, letters);
	await follow(page.getByRole('link', { name: 'People' }).first());
	await expect(page.getByRole('heading', { level: 1, name: 'People' })).toBeVisible();
	await expect(page).toHaveURL(/\/contacts$/);
	await follow(homeLink(page));
	await expect(homeField(page)).toHaveValue(`Spaten ${letters}`);
});

const homeHeading = (page: Page) => page.getByRole('heading', { level: 1, name: 'What happened?' });

// Each page is waited for before the next press: one overtaken while it loads never becomes a step of the history.
async function openHome(page: Page): Promise<void> {
	await follow(homeLink(page));
	await expect(homeHeading(page)).toBeAttached();
}

/** From Home to `person` through the list, so that a step of two goes back to Home. */
async function throughPeopleTo(page: Page, person: string): Promise<void> {
	await follow(page.getByRole('link', { name: 'People' }).first());
	await expect(page.getByTestId('people-directory')).toBeAttached();
	await follow(page.locator(`a[href="${person}"]`).first());
	await expect(page).toHaveURL(new RegExp(`${person}$`));
}

/** The address is Home's at once, while the person's page still stands until Home has loaded. */
async function backToHome(page: Page): Promise<void> {
	await page.evaluate(() => history.go(-2));
	await expect(homeHeading(page)).toBeAttached();
}

test('a Back to Home on a window narrowed since keeps both texts for the sheet', async ({
	page
}) => {
	const letters = await onNewPerson(page);
	const person = new URL(page.url()).pathname;
	await openHome(page);
	await homeField(page).fill('Typed on Home');
	await throughPeopleTo(page, person);
	await undoWhileEditingOnPerson(page, letters);
	await page.setViewportSize({ width: 412, height: 915 });
	await backToHome(page);
	await page.locator('nav').getByRole('link', { name: 'Write a moment' }).click();
	await expect(homeField(page)).toHaveValue(`Spaten ${letters}\n\nTyped on Home`);
});

test('a Back to Home keeps both the text that waited and what Home held', async ({ page }) => {
	const letters = await onNewPerson(page);
	const person = new URL(page.url()).pathname;
	await openHome(page);
	await homeField(page).fill('Typed on Home');
	await throughPeopleTo(page, person);
	await undoWhileEditingOnPerson(page, letters);
	await backToHome(page);
	await expect(homeField(page)).toHaveValue(`Spaten ${letters}\n\nTyped on Home`);
});

test('on Home the text waiting for a kept moment’s edit is there again after leaving', async ({
	page
}) => {
	const letters = runLetters();
	await holdClock(page);
	await page.route(COMMANDS, (route) => route.abort());
	await keepOnHome(page, `Harke ${letters}`);
	await keepOnHome(page, `Spaten ${letters}`);
	const outbox = page.getByTestId('outbox');
	await outbox
		.locator('article', { hasText: `Harke ${letters}` })
		.getByRole('button', { name: 'Edit' })
		.click();
	await expect(homeField(page)).toHaveValue(new RegExp(`Harke ${letters}`));
	await toast(page).last().getByRole('button', { name: 'Undo' }).click();
	await expect(undone(page)).toHaveText('Undone');
	await expect(outbox).not.toContainText(`Spaten ${letters}`);
	await follow(page.getByRole('link', { name: 'People' }).first());
	await expect(page).toHaveURL(/\/contacts$/);
	await follow(homeLink(page));
	await expect(homeField(page)).toHaveValue(new RegExp(`^Spaten ${letters}`));
});

test('on the journal page the focus is on the moment after an edit or a removal is undone', async ({
	page
}) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Alt ${letters}`);
	await follow(page.getByRole('link', { name: 'Open journal' }));
	await expect(page).toHaveURL(/\/journal$/);
	const card = (text: string) => page.locator('main article', { hasText: text });
	await card(`Alt ${letters}`).getByRole('button', { name: 'Edit moment' }).click();
	await editor(page).getByRole('textbox', { name: 'Moment' }).fill(`Neu ${letters}`);
	await editor(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(card(`Neu ${letters}`)).toBeVisible();
	await undoOf(page, 'Changes saved').click();
	await expect(card(`Alt ${letters}`)).toBeFocused();

	await card(`Alt ${letters}`).getByRole('button', { name: 'Delete moment' }).click();
	await expect(card(`Alt ${letters}`)).toHaveCount(0);
	await undoOf(page, 'Moment removed').click();
	await expect(card(`Alt ${letters}`)).toBeFocused();
});

test('pictures added in an edit go again with its Undo, those from Immich too', async ({
	page
}) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Bilder ${letters}`);
	const row = story(page, `Bilder ${letters}`);
	await row.getByRole('button', { name: 'Edit moment' }).click();
	const add = editor(page).getByRole('button', { name: 'Add photos' });
	await add.click();
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('menuitem', { name: /device/i }).click();
	await (await chooser).setFiles({ name: 'a.png', mimeType: 'image/png', buffer: PICTURE });
	await add.click();
	await page.getByRole('menuitem', { name: 'From Immich' }).click();
	const sheet = page.getByTestId('immich-library').filter({ visible: true });
	await sheet.getByRole('button', { name: 'An earlier day with photos' }).click();
	await sheet.getByTestId('immich-library-photos').getByRole('button').first().click();
	await sheet.getByRole('button', { name: 'Add 1 photo', exact: true }).click();
	await editor(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(editor(page)).toHaveCount(0);
	const pictures = row.locator('img[src^="/media/"]');
	await expect(pictures).toHaveCount(2);
	await undoOf(page, 'Changes saved').click();
	await expect(undone(page)).toHaveText('Undone');
	await expect(pictures).toHaveCount(0);
	await page.reload();
	await appReady(page);
	await expect(row).toHaveCount(1);
	await expect(pictures).toHaveCount(0);
});

test.describe('on a phone', () => {
	test.use({ hasTouch: true, isMobile: true, viewport: { width: 412, height: 915 } });

	test('a Back to Home leaves the text that waited for the sheet', async ({ page }) => {
		const letters = await onNewPerson(page);
		const person = new URL(page.url()).pathname;
		await openHome(page);
		await throughPeopleTo(page, person);
		await undoWhileEditingOnPerson(page, letters);
		await backToHome(page);
		await page.locator('nav').getByRole('link', { name: 'Write a moment' }).click();
		await expect(homeField(page)).toHaveValue(`Spaten ${letters}`);
	});

	test('the text that waited survives leaving Home before the sheet was opened', async ({
		page
	}) => {
		const letters = await onNewPerson(page);
		await undoWhileEditingOnPerson(page, letters);
		await follow(homeLink(page));
		await expect(page.getByTestId('outbox')).toContainText(`Harke ${letters}`);
		await follow(page.getByRole('link', { name: 'People' }).first());
		await expect(page).toHaveURL(/\/contacts$/);
		await follow(page.locator('nav').getByRole('link', { name: 'Write a moment' }));
		await expect(homeField(page)).toHaveValue(`Spaten ${letters}`);
	});

	test('the text that waited follows a kept moment edited before the sheet was opened', async ({
		page
	}) => {
		const letters = await onNewPerson(page);
		await undoWhileEditingOnPerson(page, letters);
		await follow(homeLink(page));
		await page
			.getByTestId('outbox')
			.locator('article', { hasText: `Harke ${letters}` })
			.getByRole('button', { name: 'Edit' })
			.click();
		await expect(homeField(page)).toHaveValue(`Harke ${letters}`);
		await homeField(page).press('ControlOrMeta+Enter');
		await expect(homeField(page)).toHaveValue(`Spaten ${letters}`);
	});

	test('what the closed sheet held stays below the text taken back', async ({ page }) => {
		const letters = runLetters();
		const text = `Muscheln ${letters}`;
		await addPerson(page, 'Undine', `Ruckholt${letters}`);
		await signIn(page);
		const sheet = page.getByTestId('compose-sheet');
		const openSheet = () =>
			page.locator('nav').getByRole('link', { name: 'Write a moment' }).click();
		await holdClock(page);
		await openSheet();
		const typed = await writeOnHome(page, text);
		await save(page).click();
		await expect(sheet).toHaveCount(0);
		await openSheet();
		await homeField(page).fill('Typed since');
		await page.getByTestId('quick-forms').getByRole('button', { name: 'Gift idea' }).click();
		const form = page.getByTestId('quick-form');
		await pickPerson(form.getByRole('combobox', { name: 'For whom' }), `Undine Ruckholt${letters}`);
		await form.getByLabel('What?').fill(`Sieb ${letters}`);
		await form.getByRole('button', { name: 'Save idea' }).click();
		await expect(sheet).toHaveCount(0);
		await undoOf(page, 'Moment saved').click();
		await expect(sheet).toBeVisible();
		await expect(homeField(page)).toHaveValue(`${typed}\n\nTyped since`);
		await expect(homeField(page)).toBeFocused();
	});
});
