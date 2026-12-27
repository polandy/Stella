import { readFileSync } from 'node:fs';
import { expect, FIXED_NOW, test, type Locator, type Page } from './test';
import { addPerson, appReady, pickDay, signIn } from './app';
import {
	editor,
	follow,
	holdClock,
	onNewPerson,
	runLetters,
	saveInStory,
	story,
	toast
} from './moment-toast';
import { expectFitsWidth, FITTED_SIZES, SCHEMES } from './width';

// The journal page's form (docs/dev/02 §2.20, docs/dev/05 §5.5): writing, cancelling with its Undo, editing, and what stays in view.

test.use({ shiftedDate: false });

const PICTURE = {
	name: 'a.png',
	mimeType: 'image/png',
	buffer: readFileSync('e2e/fixtures/monica-photos/photos/ottilie-avatar.png')
};
const LONG = Array.from({ length: 60 }, (_, line) => `Line ${line + 1} of a long day`).join('\n');

const form = (page: Page) => page.locator('form[action="?/save"]');
const text = (scope: Locator) => scope.getByRole('textbox', { name: 'Moment', exact: true });
const title = (scope: Locator) => scope.getByRole('textbox', { name: 'Title (optional)' });
const audience = (scope: Locator) => scope.getByRole('switch', { name: 'Share with household' });
const bar = (scope: Locator) => scope.getByTestId('moment-bar');
const write = (page: Page) => page.getByRole('button', { name: 'Write a moment' });
const discarded = (page: Page, says: string) => toast(page).filter({ hasText: says });
const removed = (page: Page) => toast(page).filter({ hasText: 'Moment removed' });
const card = (page: Page, says: string) => page.locator('main article', { hasText: says });

async function toJournal(page: Page): Promise<string> {
	await follow(page.getByRole('link', { name: 'Open journal' }));
	await expect(page).toHaveURL(/\/journal$/);
	return page.url();
}

/** A new person's journal, the form open. */
async function composeOnNewPerson(page: Page): Promise<Locator> {
	await onNewPerson(page);
	await toJournal(page);
	await write(page).click();
	await expect(text(form(page))).toBeFocused();
	await expect(form(page)).toContainText('@ for people, # for tags, Markdown works too');
	return form(page);
}

async function pickPicture(page: Page, scope: Locator): Promise<void> {
	await scope.getByRole('button', { name: 'Add photos' }).click();
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('menuitem', { name: 'From this device' }).click();
	await (await chooser).setFiles([PICTURE]);
	await expect(scope.getByTestId('picked-photo')).not.toHaveCount(0);
}

const box = async (of: Locator) => {
	const drawn = await of.boundingBox();
	if (!drawn) throw new Error('not drawn');
	return { ...drawn, bottom: drawn.y + drawn.height, right: drawn.x + drawn.width };
};

/** The filled buttons on screen, by what they say. */
const primaries = (page: Page) =>
	page
		.locator('main .btn.primary')
		.filter({ visible: true })
		.allInnerTexts()
		.then((said) => said.map((words) => words.trim()));

test.beforeEach(async ({ page }) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
});

test('writes a moment on an older day with a title, a photo and its own audience', async ({
	page
}) => {
	const open = await composeOnNewPerson(page);
	// The day the household is on until another one is picked.
	await expect(open.getByRole('button', { name: 'Day: Today' })).toBeVisible();
	await pickDay(open, '2019-03-09');
	await expect(open.getByRole('button', { name: /^Day: .*9 Mar.*2019$/ })).toBeVisible();
	await title(open).fill('First steps');
	await text(open).fill('Across the garden #Meilenstein');
	await expect(open.getByTestId('tags-line')).toContainText('#Meilenstein');
	await audience(open).uncheck({ force: true });
	await pickPicture(page, open);
	await pickPicture(page, open);
	await open.getByRole('button', { name: 'Drop new photo 2 of 2' }).click();
	await expect(open.getByTestId('picked-photo')).toHaveCount(1);
	await open.getByRole('button', { name: 'Save moment' }).click();
	await expect(open).toHaveCount(0);
	await expect(write(page)).toBeFocused();

	const day = page.locator('main li', { has: page.getByRole('heading', { name: /9 March 2019/ }) });
	const saved = day.locator('article');
	await expect(saved).toHaveCount(1);
	await saved
		.getByRole('button', { name: /hidden\. Show$/ })
		.first()
		.click();
	await expect(saved.getByRole('heading', { name: 'First steps' })).toBeVisible();
	await expect(saved).toContainText('Across the garden');
	await expect(saved.locator('img[src^="/media/"]')).toHaveCount(1);
});

test('typing and deleting in the middle of a text stays there, new and edited', async ({
	page
}) => {
	const open = await composeOnNewPerson(page);
	const inTheMiddle = async (scope: Locator) => {
		await text(scope).fill('Hello world');
		await text(scope).press('Home');
		for (let step = 0; step < 'Hello'.length; step++) await text(scope).press('ArrowRight');
		await text(scope).pressSequentially(', dear');
		await expect(text(scope)).toHaveValue('Hello, dear world');
		await text(scope).press('Backspace');
		await text(scope).press('Backspace');
		await expect(text(scope)).toHaveValue('Hello, de world');
	};
	await inTheMiddle(open);
	await open.getByRole('button', { name: 'Save moment' }).click();
	await card(page, 'Hello, de world').getByRole('button', { name: 'Edit moment' }).click();
	await inTheMiddle(editor(page));
});

test('removing the moment being edited puts its edit away', async ({ page }) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Alt ${letters}`);
	await toJournal(page);
	await write(page).click();
	await card(page, `Alt ${letters}`).getByRole('button', { name: 'Edit moment' }).click();
	expect(await primaries(page)).toEqual(['Save changes']);
	await page.locator('main article').getByRole('button', { name: 'Delete moment' }).click();
	await expect(editor(page)).toHaveCount(0);
	expect(await primaries(page)).toEqual(['Save moment']);
});

test('Cancel puts the moment away, and Undo brings all of it back', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	await pickDay(open, '2019-03-09');
	await title(open).fill('First steps');
	await text(open).fill('Across the garden');
	await audience(open).uncheck({ force: true });
	await pickPicture(page, open);
	await open.getByRole('button', { name: 'Cancel' }).click();
	await expect(open).toHaveCount(0);
	await expect(write(page)).toBeFocused();

	await discarded(page, 'Moment discarded').getByRole('button', { name: 'Undo' }).click();
	await expect(text(open)).toHaveValue('Across the garden');
	await expect(text(open)).toBeFocused();
	await expect(title(open)).toHaveValue('First steps');
	await expect(open.getByRole('button', { name: /^Day: .*9 Mar.*2019$/ })).toBeVisible();
	await expect(audience(open)).not.toBeChecked();
	const picture = open.getByTestId('picked-photo').locator('img');
	await expect(picture).toHaveCount(1);
	// Drawn again, not the address of a picture let go with the form.
	await expect
		.poll(() => picture.evaluate((img) => (img instanceof HTMLImageElement ? img.naturalWidth : 0)))
		.toBeGreaterThan(0);
});

test('Undo keeps what was written since below the text it brings back', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	await text(open).fill('Across the garden');
	await open.getByRole('button', { name: 'Cancel' }).click();
	await write(page).click();
	await expect(text(open)).toHaveValue('');
	await text(open).fill('Written since');
	await discarded(page, 'Moment discarded').getByRole('button', { name: 'Undo' }).click();
	await expect(text(open)).toHaveValue('Across the garden\n\nWritten since');
});

test('Undo from another page leads back to the journal with the text', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	const journal = page.url();
	await text(open).fill('Across the garden');
	await open.getByRole('button', { name: 'Cancel' }).click();
	await follow(page.getByRole('link', { name: 'People' }).first());
	await expect(page).toHaveURL(/\/contacts$/);
	await discarded(page, 'Moment discarded').getByRole('button', { name: 'Undo' }).click();
	await expect(page).toHaveURL(journal);
	await expect(text(open)).toHaveValue('Across the garden');
	await expect(text(open)).toBeFocused();
});

test('Undo from another page keeps the text through a removal on its way and a journal out of reach', async ({
	page
}) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Eins ${letters}`);
	const journal = await toJournal(page);
	await write(page).click();
	await text(form(page)).fill('Across the garden');
	await form(page).getByRole('button', { name: 'Cancel' }).click();
	await page.goBack();
	await expect(story(page, `Eins ${letters}`)).toHaveCount(1);
	const undo = discarded(page, 'Moment discarded').getByRole('button', { name: 'Undo' });

	const reads = '**/journal/__data.json*';
	await page.route(reads, (route) => route.abort());
	await undo.click();
	await expect(undo).toBeEnabled();
	await expect(form(page)).toHaveCount(0);
	await page.unroute(reads);

	// A removal waiting for its window is sent on the way.
	await story(page, `Eins ${letters}`).getByRole('button', { name: 'Remove' }).click();
	await undo.click();
	await expect(page).toHaveURL(journal);
	await expect(text(form(page))).toHaveValue('Across the garden');
	await expect(card(page, `Eins ${letters}`)).toHaveCount(0);
});

test('Cancel on an empty form says nothing, and Escape never discards text', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	await open.getByRole('button', { name: 'Cancel' }).click();
	await expect(open).toHaveCount(0);
	await expect(toast(page)).toHaveCount(0);

	await write(page).click();
	await text(open).fill('Across the garden');
	await text(open).press('Escape');
	await title(open).press('Escape');
	await expect(text(open)).toHaveValue('Across the garden');
	await expect(toast(page)).toHaveCount(0);
});

test('an edit cancelled comes back with Undo, its day and audience only shown', async ({
	page
}) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Alt ${letters}`);
	await toJournal(page);
	const pencil = card(page, `Alt ${letters}`).getByRole('button', { name: 'Edit moment' });
	await expect(write(page)).toHaveClass(/primary/);
	await pencil.click();
	await expect(write(page)).toHaveClass(/secondary/);
	expect(await primaries(page)).toEqual(['Save changes']);
	await expect(editor(page).getByTestId('fixed-day')).toHaveText('Today');
	await expect(editor(page).getByTestId('fixed-audience')).toHaveText('Shared');
	await expect(editor(page).getByRole('switch')).toHaveCount(0);
	await expect(editor(page).getByRole('button', { name: /^Day:/ })).toHaveCount(0);

	// Nothing changed: nothing to bring back.
	await editor(page).getByRole('button', { name: 'Cancel' }).click();
	await expect(editor(page)).toHaveCount(0);
	await expect(pencil).toBeFocused();
	await expect(discarded(page, 'Changes discarded')).toHaveCount(0);

	await pencil.click();
	await text(editor(page)).fill(`Neu ${letters}`);
	await title(editor(page)).fill('Later');
	await pickPicture(page, editor(page));
	await editor(page).getByRole('button', { name: 'Cancel' }).click();
	await expect(card(page, `Alt ${letters}`)).toBeVisible();
	await discarded(page, 'Changes discarded').getByRole('button', { name: 'Undo' }).click();
	await expect(text(editor(page))).toHaveValue(`Neu ${letters}`);
	await expect(text(editor(page))).toBeFocused();
	await expect(title(editor(page))).toHaveValue('Later');
	await expect(editor(page).getByTestId('picked-photo')).toHaveCount(1);
	await editor(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(card(page, `Neu ${letters}`).getByRole('heading', { name: 'Later' })).toBeVisible();
});

test('the pencil closes an edit as Cancel does, and one in Activity is brought back in the journal', async ({
	page
}) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Alt ${letters}`);
	const row = story(page, `Alt ${letters}`);
	await row.getByRole('button', { name: 'Edit moment' }).click();
	await text(editor(page)).fill(`Neu ${letters}`);
	// Its words are in the field now, so the row is found by the editor.
	const opened = page.locator('[data-story-item]', { has: editor(page) });
	await opened.getByRole('button', { name: 'Edit moment' }).click();
	await expect(editor(page)).toHaveCount(0);
	await toJournal(page);
	await discarded(page, 'Changes discarded').getByRole('button', { name: 'Undo' }).click();
	await expect(text(editor(page))).toHaveValue(`Neu ${letters}`);
});

test('an edit brought back takes the place of another, which is offered back in turn', async ({
	page
}) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Eins ${letters}`);
	await toJournal(page);
	await write(page).click();
	await pickDay(form(page), '2019-03-09');
	await text(form(page)).fill(`Zwei ${letters}`);
	await form(page).getByRole('button', { name: 'Save moment' }).click();
	await expect(form(page)).toHaveCount(0);

	await card(page, `Eins ${letters}`).getByRole('button', { name: 'Edit moment' }).click();
	await text(editor(page)).fill('first change');
	// Opening another entry puts this one away as Cancel does.
	await card(page, `Zwei ${letters}`).getByRole('button', { name: 'Edit moment' }).click();
	await expect(text(editor(page))).toHaveValue(`Zwei ${letters}`);
	await text(editor(page)).fill('second change');
	const undo = discarded(page, 'Changes discarded').getByRole('button', { name: 'Undo' });
	await undo.click();
	await expect(text(editor(page))).toHaveValue('first change');
	await expect(undo).toHaveCount(1);
	await undo.click();
	await expect(text(editor(page))).toHaveValue('second change');
});

for (const place of ['journal', 'Activity'] as const) {
	test(`removing a moment while it is edited offers one Undo, for it and its changes, in the ${place}`, async ({
		page
	}) => {
		const letters = await onNewPerson(page);
		await saveInStory(page, `Alt ${letters}`);
		if (place === 'journal') await toJournal(page);
		const row = (says: string | Locator) =>
			page
				.locator(place === 'journal' ? 'main article' : '[data-story-item]')
				.filter(typeof says === 'string' ? { hasText: says } : { has: says });
		await row(`Alt ${letters}`).getByRole('button', { name: 'Edit moment' }).click();
		await text(editor(page)).fill(`Neu ${letters}`);
		await row(editor(page))
			.getByRole('button', { name: /^(Delete|Remove) moment$/ })
			.click();
		await expect(editor(page)).toHaveCount(0);
		await expect(removed(page)).toHaveCount(1);
		await expect(discarded(page, 'Changes discarded')).toHaveCount(0);
		await removed(page).getByRole('button', { name: 'Undo' }).click();
		await expect(text(editor(page))).toHaveValue(`Neu ${letters}`);
		await expect(text(editor(page))).toBeFocused();

		await page.reload();
		await appReady(page);
		await expect(row(`Alt ${letters}`)).toBeVisible();
	});
}

test('Undo of a cancelled edit takes back the removal of its moment, never sends it', async ({
	page
}) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Alt ${letters}`);
	await toJournal(page);
	await card(page, `Alt ${letters}`).getByRole('button', { name: 'Edit moment' }).click();
	await text(editor(page)).fill(`Neu ${letters}`);
	await editor(page).getByRole('button', { name: 'Cancel' }).click();
	await card(page, `Alt ${letters}`).getByRole('button', { name: 'Delete moment' }).click();
	await expect(card(page, `Alt ${letters}`)).toHaveCount(0);
	await discarded(page, 'Changes discarded').getByRole('button', { name: 'Undo' }).click();
	await expect(text(editor(page))).toHaveValue(`Neu ${letters}`);
	await expect(text(editor(page))).toBeFocused();
	await expect(removed(page)).toHaveCount(0);

	await page.reload();
	await appReady(page);
	await expect(card(page, `Alt ${letters}`)).toBeVisible();
});

test('says so when the moment of a cancelled edit is gone', async ({ page }) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Alt ${letters}`);
	await toJournal(page);
	await card(page, `Alt ${letters}`).getByRole('button', { name: 'Edit moment' }).click();
	await text(editor(page)).fill(`Neu ${letters}`);
	await editor(page).getByRole('button', { name: 'Cancel' }).click();
	await card(page, `Alt ${letters}`).getByRole('button', { name: 'Delete moment' }).click();
	// Leaving the page sends the removal, which nothing takes back after that.
	await follow(page.getByRole('link', { name: 'People' }).first());
	await expect(page).not.toHaveURL(/\/journal$/);
	await discarded(page, 'Changes discarded').getByRole('button', { name: 'Undo' }).click();
	await expect(page.getByText('That could not be undone.')).toBeVisible();
	await expect(editor(page)).toHaveCount(0);
});

test('a refusal stands in the bar, and Cancel takes it along', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	await text(open).fill('   ');
	await open.getByRole('button', { name: 'Save moment' }).click();
	await expect(bar(open).getByRole('alert')).toHaveText('Please write something before saving.');
	await open.getByRole('button', { name: 'Cancel' }).click();
	await expect(open).toHaveCount(0);
	await write(page).click();
	await expect(open.getByRole('alert')).toHaveCount(0);
});

test('says a moment joins that day only for the same day and audience, a tag filter aside', async ({
	page
}) => {
	const open = await composeOnNewPerson(page);
	const joins = open.getByTestId('same-day');
	await expect(joins).toBeHidden();
	await text(open).fill('Morning swim #Schwimmen');
	await open.getByRole('button', { name: 'Save moment' }).click();
	await expect(open).toHaveCount(0);

	await write(page).click();
	await expect(joins).toHaveText('This will be added to your moment of that day.');
	await expect(joins).toBeVisible();
	const before = await box(bar(open));
	await audience(open).uncheck({ force: true });
	await expect(joins).toBeHidden();
	// The line's place is kept, so nothing under it moves.
	expect(await box(bar(open))).toEqual(before);
	await audience(open).check({ force: true });
	await pickDay(open, '2019-03-09');
	await expect(joins).toBeHidden();

	// Filtered by a tag of another day, the moment of today is out of sight, the line is not.
	await text(open).fill('Snow #Schnee');
	await open.getByRole('button', { name: 'Save moment' }).click();
	await expect(open).toHaveCount(0);
	await page.goto(`${page.url()}?tag=schnee`);
	await appReady(page);
	await expect(card(page, 'Morning swim')).toHaveCount(0);
	await write(page).click();
	await expect(joins).toBeVisible();
});

test('one filled button however many forms are open, and the header stays where it is', async ({
	page
}) => {
	const letters = await onNewPerson(page);
	await toJournal(page);
	// Empty, the journal's invitation is the one filled button.
	expect(await primaries(page)).toEqual(['Write the first moment']);
	const heading = page.getByRole('heading', { name: 'Journal', level: 1 });
	const at = await box(heading);
	await write(page).click();
	await expect(write(page)).toBeHidden();
	await expect(page.getByRole('button', { name: 'Close' })).toHaveCount(0);
	expect(await box(heading)).toEqual(at);
	expect(await primaries(page)).toEqual(['Save moment']);
	await text(form(page)).fill(`Eins ${letters}`);
	await form(page).getByRole('button', { name: 'Save moment' }).click();
	await expect(card(page, `Eins ${letters}`)).toBeVisible();

	await card(page, `Eins ${letters}`).getByRole('button', { name: 'Edit moment' }).click();
	await write(page).click();
	expect(await primaries(page)).toEqual(['Save moment']);
	await form(page).getByRole('button', { name: 'Cancel' }).click();
	expect(await primaries(page)).toEqual(['Save changes']);
});

test('the lists open at the caret, in the journal and in a note', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	const beside = async (field: Locator, list: Locator, line: number) => {
		await expect(list).toBeVisible();
		const [from, at] = [await box(field), await box(list)];
		const [lineHeight, padding] = await field.evaluate((el) => {
			const style = getComputedStyle(el);
			return [parseFloat(style.lineHeight), parseFloat(style.paddingTop)] as const;
		});
		// Hangs from the line being written or stands on it, wherever the field ends.
		const lineTop = from.y + padding + (line - 1) * lineHeight;
		const apart = at.y > lineTop ? at.y - (lineTop + lineHeight) : lineTop - at.bottom;
		expect(Math.abs(apart)).toBeLessThanOrEqual(8);
		return at.x - from.x;
	};
	await text(open).fill('');
	await text(open).pressSequentially('Walked home with @Le');
	expect(await beside(text(open), page.getByTestId('mention-picker'), 1)).toBeGreaterThan(60);
	await text(open).press('Escape');
	await expect(page.getByTestId('mention-picker')).toHaveCount(0);
	await expect(open).toBeVisible();
	await text(open).pressSequentially(' and\nthen up to the hut #Hu');
	await beside(text(open), page.getByTestId('tag-picker'), 2);

	await page.goto(page.url().replace(/\/journal$/, ''));
	await appReady(page);
	await page.locator('#section-notes').getByRole('button', { name: 'Add note' }).click();
	const note = page.getByRole('textbox', { name: 'Note' });
	const small = await box(note);
	await note.fill(LONG);
	expect((await box(note)).height).toBeGreaterThan(small.height * 5);
	expect(await note.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
	await note.fill('');
	await note.pressSequentially('Walked home with @Le');
	await beside(note, page.getByTestId('mention-picker'), 1);
	await expect(page.getByTestId('tags-line')).toHaveCount(0);
});

const LOOKS = [
	{ name: 'a phone', viewport: { width: 400, height: 860 }, touch: true },
	{ name: 'a tablet', viewport: { width: 744, height: 1133 }, touch: true },
	{ name: 'a computer', viewport: { width: 1280, height: 800 }, touch: false }
] as const;

for (const look of LOOKS) {
	test.describe(`on ${look.name}`, () => {
		test.use({ viewport: look.viewport, hasTouch: look.touch, isMobile: look.touch });

		test('the field grows with its text, and the bar keeps to the foot of the page', async ({
			page
		}) => {
			const open = await composeOnNewPerson(page);
			// A phone's own tab bar is what the bar stands on; a wide screen has none.
			const tabs = page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).last();
			const foot = look.viewport.width < 768 ? (await box(tabs)).y : look.viewport.height;
			await text(open).fill(LONG);
			await text(open).press('End');
			await text(open).pressSequentially('!');
			expect(
				await text(open).evaluate((el) => el.scrollHeight - el.clientHeight)
			).toBeLessThanOrEqual(1);
			// Written at the end, the line stands above the bar.
			const last = await text(open).evaluate(
				(el) => el.getBoundingClientRect().bottom - parseFloat(getComputedStyle(el).paddingBottom)
			);
			expect(last).toBeLessThanOrEqual((await box(bar(open))).y + 1);

			// From the top: the bar is at the foot, above the tab bar, off day and title.
			await page.locator('#content').evaluate((el) => el.scrollTo(0, 0));
			// Its ground reaches 4 px further on a phone, so no text shows in between.
			const gap = async () => foot - (await box(bar(open))).bottom;
			await expect.poll(gap).toBeLessThanOrEqual(look.viewport.width < 768 ? 4 : 0.5);
			expect(await gap()).toBeGreaterThanOrEqual(-0.5);
			expect((await box(bar(open))).y).toBeGreaterThan((await box(title(open))).bottom);
			await expect(open.getByRole('button', { name: 'Save moment' })).toBeInViewport({ ratio: 1 });
		});

		test('a toast stands above the bar', async ({ page }) => {
			const letters = await onNewPerson(page);
			await saveInStory(page, `Eins ${letters}`);
			await toJournal(page);
			await write(page).click();
			await text(form(page)).fill(LONG);
			await page.locator('#content').evaluate((el) => el.scrollTo(0, 0));
			const said = toast(page).first();
			await expect(said).toBeVisible();
			await expect
				.poll(async () => (await box(bar(form(page)))).y - (await box(said)).bottom)
				.toBeGreaterThanOrEqual(7);
		});

		test('no label moves a button', async ({ page }) => {
			const open = await composeOnNewPerson(page);
			await text(open).fill('Across the garden');
			const places = async () => [
				await box(open.getByRole('button', { name: 'Cancel' })),
				await box(open.locator('.btn').last()),
				await box(text(open))
			];
			const before = await places();
			await audience(open).uncheck({ force: true });
			expect(await places()).toEqual(before);
			let letGo = () => {};
			const held = new Promise<void>((resolve) => (letGo = resolve));
			await page.route('**/api/commands', async (route) => {
				await held;
				await route.continue();
			});
			await open.getByRole('button', { name: 'Save moment' }).click();
			await expect(open.getByRole('button', { name: 'Saving…' })).toBeDisabled();
			await expect(open.getByRole('button', { name: 'Cancel' })).toBeDisabled();
			expect(await places()).toEqual(before);
			letGo();
			await expect(open).toHaveCount(0);
		});
	});
}

const LANGUAGES = [
	{ language: 'English', settled: /^Settings$/, edit: 'Edit moment', write: 'Write a moment' },
	{
		language: 'Deutsch',
		settled: /^Einstellungen$/,
		edit: 'Moment bearbeiten',
		write: 'Moment festhalten'
	}
] as const;

test.describe('every size in both schemes', () => {
	const choose = async (page: Page, language: string, settled: RegExp) => {
		await page.goto('/settings');
		await page.getByRole('button', { name: language }).click();
		await expect(page.getByRole('heading', { name: settled })).toBeVisible();
	};
	// The choice is stored in the profile, so it would reach every spec that runs after this one.
	test.afterEach(({ page }) => choose(page, 'English', /^Settings$/));

	for (const spoken of LANGUAGES) {
		test(`fits, new and edited, with a list open, in ${spoken.language}`, async ({ page }) => {
			const says = `Alt in Breiten ${runLetters()}`;
			await addPerson(page, 'Undine', `Breitenmoser-Hinterschwepfinger${runLetters()}`);
			await holdClock(page);
			await saveInStory(page, says);
			const person = page.url().replace(/[?#].*$/, '');
			await choose(page, spoken.language, spoken.settled);
			const everyLook = async () => {
				for (const size of [...FITTED_SIZES, { width: 744, height: 1133 }]) {
					for (const scheme of SCHEMES) {
						await page.setViewportSize(size);
						await page.emulateMedia({ colorScheme: scheme });
						await expectFitsWidth(page);
					}
				}
			};
			await page.goto(`${person}/journal`);
			await card(page, says).getByRole('button', { name: spoken.edit }).click();
			await page.locator('main').getByRole('button', { name: spoken.write }).click();
			await form(page).locator('input[type="file"]').setInputFiles([PICTURE]);
			await expect(form(page).getByTestId('picked-photo')).toHaveCount(1);
			await everyLook();
			await text(form(page)).pressSequentially('Up the whole long hill to the hut with @Le');
			await expect(page.getByTestId('mention-picker')).toBeVisible();
			await everyLook();
			// The person's Activity holds the same editor in a narrower card.
			await page.goto(person);
			await story(page, says).getByRole('button', { name: spoken.edit }).click();
			await expect(bar(editor(page))).toBeVisible();
			await everyLook();
		});
	}
});
