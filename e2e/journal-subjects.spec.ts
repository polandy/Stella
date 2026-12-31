import { readFileSync } from 'node:fs';
import { expect, test, type Page } from './test';
import { appReady, mention, pickPerson, signIn } from './app';
import { personIdOf, seedHousehold } from './seed';

// One moment about several people (docs/dev/02 §2.20.3); the family is invented, the home made through the address editor, and each moment has its own day so none join.

const PIXEL = readFileSync('e2e/fixtures/monica-photos/photos/ottilie-avatar.png');

const ANCHOR = 'Ruedi Hochuli';
const OTHERS = ['Vreni Hochuli', 'Lea Hochuli', 'Tim Hochuli'];
const PRIVATE = 'Jonas Hochuli';
const ADDRESS = 'Aarestrasse 7\n3005 Bern';

const composer = (page: Page) => page.getByTestId('story-composer');
const field = (page: Page) => composer(page).getByLabel(/^What happened with/);
const saveButton = (page: Page) => composer(page).getByRole('button', { name: /^Save/ });
const offer = (page: Page) => page.locator('[data-home-offer]');
const offerButton = (page: Page) =>
	page.getByRole('button', { name: 'Add Lea, Tim & Vreni to the moment' });
const subjects = (page: Page) => page.getByRole('group', { name: 'People in this moment' });

async function openPerson(page: Page, name: string): Promise<void> {
	await page.goto(`/contacts/${personIdOf(name)}`);
	await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
	await appReady(page);
}

async function openJournal(page: Page, name: string): Promise<void> {
	await openPerson(page, name);
	await page.getByRole('link', { name: 'Open journal' }).click();
	await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible();
	await appReady(page);
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('sets up a home of four, with one private member', async ({ page }) => {
	await seedHousehold(
		page,
		[ANCHOR, ...OTHERS, PRIVATE],
		[],
		{},
		[],
		[],
		[],
		{},
		{},
		Object.fromEntries([ANCHOR, ...OTHERS, PRIVATE].map((name) => [name, ADDRESS])),
		{},
		{},
		[PRIVATE]
	);
	await openPerson(page, ANCHOR);
	await page
		.getByTestId('identity-facts')
		.locator('[data-fact="address"]')
		.getByRole('button', { name: /^Edit address/ })
		.click();
	const frame = page.locator('[data-fact-editor="address"]').locator('[data-address]');
	await frame.getByRole('button', { name: 'Also lives here …' }).click();
	const share = frame.getByTestId('share-home');
	for (const name of [...OTHERS, PRIVATE]) await pickPerson(share.getByRole('combobox'), name);
	await share.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(page.locator('[data-fact-editor="address"]')).toHaveCount(0);
});

test('a journal offers the home, never preselected, and one moment lands in every journal', async ({
	page
}) => {
	await openPerson(page, ANCHOR);
	await page.getByTestId('identity-actions').getByRole('link', { name: 'Write a moment' }).click();
	await expect(subjects(page).locator('[data-subject]')).toHaveCount(0);
	await expect(page.getByText('· goes to Ruedi’s journal')).toBeVisible();
	// The private member waits for a private moment.
	await expect(offer(page)).toContainText('Jonas only in a private moment');

	await offerButton(page).click();
	await expect(subjects(page).locator('[data-subject]')).toHaveCount(3);
	await expect(page.getByText('· goes to 4 journals')).toBeVisible();
	await expect(offer(page)).toHaveCount(0);

	await field(page).fill('Abend am Aareufer mit Fondue');
	await saveButton(page).click();
	await expect(composer(page)).toBeHidden();

	for (const name of [ANCHOR, ...OTHERS]) {
		await openJournal(page, name);
		const entries = page.locator('article', { hasText: 'Abend am Aareufer mit Fondue' });
		await expect(entries).toHaveCount(1);
		const first = name.split(' ')[0];
		const others = [ANCHOR, ...OTHERS].map((n) => n.split(' ')[0]).filter((n) => n !== first);
		for (const other of others) {
			await expect(
				entries.getByTestId('moment-with').getByRole('link', { name: other })
			).toBeVisible();
		}
		await expect(entries.getByTestId('moment-with').getByRole('link', { name: first })).toHaveCount(
			0
		);
	}
});

test('Home offers the home once the first @ names an anchor, and the stream shows one row', async ({
	page
}) => {
	await expect(page.getByLabel('What happened?')).toBeVisible();
	await expect(offer(page)).toHaveCount(0);

	const capture = page.getByLabel('What happened?');
	await capture.pressSequentially('Grillabend bei ');
	await mention(page, 'Ruedi', /Ruedi Hochuli/);
	await expect(offerButton(page)).toBeVisible();
	await offerButton(page).click();
	await expect(page.getByText('· goes to 4 journals')).toBeVisible();

	await capture.pressSequentially('im Garten');
	await page.getByRole('button', { name: /^Save/ }).click();

	const rows = page.locator('article', { hasText: 'Grillabend bei' });
	await expect(rows).toHaveCount(1);
	for (const name of [ANCHOR, ...OTHERS]) {
		await expect(rows.first().getByRole('link', { name }).first()).toBeAttached();
	}
});

test('the home offer takes the text’s whole width under the line of people, in the page and in Focus', async ({
	page
}) => {
	await page.setViewportSize({ width: 412, height: 915 });
	await page.goto('/?compose');
	await appReady(page);
	await mention(page, 'Ruedi', /Ruedi Hochuli/);
	await expect(offerButton(page)).toBeVisible();
	// The line and what it opened come before *Focus* (docs/dev/05, the Home screen).
	await offerButton(page).focus();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: 'Focus', exact: true })).toBeFocused();
	const edges = async () => {
		const [form, people, home] = await Promise.all(
			[
				page.locator('form:has([data-moment-body])'),
				page.locator('[data-anchor]'),
				offer(page)
			].map(async (part) => {
				const drawn = await part.boundingBox();
				if (!drawn) throw new Error('not drawn');
				return { ...drawn, right: drawn.x + drawn.width, bottom: drawn.y + drawn.height };
			})
		);
		if (!form || !people || !home) throw new Error('not drawn');
		return { left: home.x - form.x, right: form.right - home.right, gap: home.y - people.bottom };
	};
	expect(await edges()).toEqual({ left: 12, right: 12, gap: 8 });
	await page.getByRole('button', { name: 'Focus', exact: true }).click();
	await expect(page.getByTestId('focus-top')).toBeVisible();
	// The column of Focus has 4 px of its own.
	expect(await edges()).toEqual({ left: 16, right: 16, gap: 8 });
});

test('a private person greys with a lock once the moment is shared, and Save waits', async ({
	page
}) => {
	await openPerson(page, ANCHOR);
	await page.getByTestId('identity-actions').getByRole('link', { name: 'Write a moment' }).click();
	await field(page).fill('Sternenhimmel über dem Garten');
	const save = saveButton(page);

	await page.getByRole('switch', { name: 'Share with household' }).uncheck({ force: true });
	// Private, the whole home is on offer, Jonas with it.
	await page.getByRole('button', { name: 'Add Jonas, Lea, Tim & Vreni to the moment' }).click();
	await expect(subjects(page).locator('[data-subject]')).toHaveCount(4);
	const jonas = subjects(page).locator(`[data-subject="${personIdOf(PRIVATE)}"]`);
	await expect(save).toBeEnabled();
	await expect(jonas.getByRole('img', { name: 'Private' })).toHaveCount(0);

	// Shared again, he is no longer fit: greyed with a lock, and Save says why instead of dropping him.
	await page.getByRole('switch', { name: 'Share with household' }).check({ force: true });
	await expect(save).toBeDisabled();
	await expect(page.getByTestId('save-hint')).toContainText('Jonas Hochuli is private to you');

	await jonas.getByRole('button', { name: 'Remove Jonas Hochuli' }).click();
	await expect(save).toBeEnabled();
});

test('photos are added and taken off in the editor, for every subject', async ({ page }) => {
	await openJournal(page, ANCHOR);
	const entry = page.locator('article', { hasText: 'Abend am Aareufer mit Fondue' });
	const stored = entry.locator('img[src^="/media/"]');
	await expect(stored).toHaveCount(0);

	await entry.getByRole('button', { name: 'Edit moment' }).click();
	const editor = page.getByTestId('journal-entry-editor');
	await editor.getByRole('button', { name: 'Add photos' }).click();
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('menuitem', { name: 'From this device' }).click();
	await (
		await chooser
	).setFiles([
		{ name: 'one.png', mimeType: 'image/png', buffer: PIXEL },
		{ name: 'two.png', mimeType: 'image/png', buffer: PIXEL }
	]);
	// A picture dropped before saving is never stored.
	await editor.getByRole('button', { name: 'Drop new photo 2 of 2' }).click();
	await expect(editor.getByRole('button', { name: /^Drop new photo/ })).toHaveCount(1);
	await editor.getByRole('button', { name: 'Save changes' }).click();
	await expect(editor).toBeHidden();
	await expect(stored).toHaveCount(1);

	// The photo follows the moment into another subject's journal.
	await openJournal(page, OTHERS[0]);
	await expect(entry.locator('img[src^="/media/"]')).toHaveCount(1);

	// Taking it off is held until Save, and Undo brings it back.
	await entry.getByRole('button', { name: 'Edit moment' }).click();
	await editor.getByRole('button', { name: 'Remove photo 1 of 1' }).click();
	await expect(editor.getByRole('status')).toHaveText('1 photo goes when you save');
	await editor.getByRole('button', { name: 'Undo' }).click();
	await editor.getByRole('button', { name: 'Remove photo 1 of 1' }).click();
	await editor.getByRole('button', { name: 'Save changes' }).click();
	await expect(editor).toBeHidden();
	await expect(entry.locator('img[src^="/media/"]')).toHaveCount(0);

	await openJournal(page, ANCHOR);
	await expect(entry.locator('img[src^="/media/"]')).toHaveCount(0);
});
