import { expect, test, type Locator, type Page } from './test';
import { addPerson, appReady, signIn } from './app';
import { expectFitsWidth, FITTED_SIZES } from './width';

// Photos from the whole Immich library wherever one is added (docs/dev/02 §2.24.9, §2.22; ADR-132); the demo's newest photos are from 1 September 2026, and each case saves to people of its own.

const NEWEST_DAY = 'Tuesday, 1 September 2026';

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** A surname only this case uses, capitalised as a name typed by hand would be. */
const surname = () => `Bildmann${runLetters()}`;

const sheet = (page: Page) => page.getByTestId('immich-library');
const tiles = (page: Page) => sheet(page).getByTestId('immich-library-photos').getByRole('button');
const dayLine = (page: Page) => sheet(page).getByTestId('immich-library-day');

/** Opens *From Immich* from the photo menu of a moment or a journal entry. */
async function fromImmichInMenu(page: Page, menuButton: Locator): Promise<void> {
	await menuButton.click();
	await page.getByRole('menuitem', { name: 'From Immich' }).click();
	await expect(sheet(page)).toBeVisible();
}

/** Steps the open sheet back to the library's newest day, which has photos. */
async function toNewestDay(page: Page): Promise<void> {
	await sheet(page).getByRole('button', { name: 'An earlier day with photos' }).click();
	await expect(dayLine(page)).toContainText(NEWEST_DAY);
	await expect(tiles(page).first()).toBeVisible();
}

/** Ticks the first `count` photos of the day and adds them; waits for the sheet to close. */
async function addFirst(page: Page, count: number): Promise<void> {
	for (let index = 0; index < count; index++) await tiles(page).nth(index).click();
	const add = count === 1 ? 'Add 1 photo' : `Add ${count} photos`;
	await sheet(page).getByRole('button', { name: add, exact: true }).click();
	await expect(sheet(page)).toBeHidden();
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('a moment takes photos from Immich through the photo menu, ticked in order', async ({
	page
}) => {
	const last = surname();
	await addPerson(page, 'Momenta', last);
	await page.getByTestId('identity-actions').getByRole('link', { name: 'Write a moment' }).click();
	const composer = page.getByTestId('story-composer');
	const field = composer.getByRole('textbox', { name: 'What happened with Momenta?' });
	await expect(field).toBeFocused();
	await field.fill('a picnic by the lake, photos from Immich');

	await fromImmichInMenu(page, composer.getByRole('button', { name: 'Add photos' }));
	await toNewestDay(page);
	await expect(tiles(page).first()).toHaveAccessibleName('Photo, 15:30');

	// Ticks are numbered in the order they were made; an untick moves the later ones up.
	const [first, second, third] = [tiles(page).nth(0), tiles(page).nth(1), tiles(page).nth(2)];
	await first.click();
	await second.click();
	await expect(first).toHaveAttribute('aria-pressed', 'true');
	await expect(first).toContainText('1');
	await expect(second).toContainText('2');
	await expect(sheet(page)).toContainText('2 ticked');
	await first.click();
	await expect(first).toHaveAttribute('aria-pressed', 'false');
	await expect(second).toContainText('1');
	await third.click();
	await expect(third).toContainText('2');

	await sheet(page).getByRole('button', { name: 'Add 2 photos', exact: true }).click();
	await expect(sheet(page)).toBeHidden();
	await expect(composer.getByTestId('photo-count')).toHaveText('2');

	await composer.getByRole('button', { name: /^Save/ }).click();
	const saved = page
		.locator('#section-story [data-story-item]')
		.filter({ hasText: 'a picnic by the lake, photos from Immich' });
	// A reference, not a copy (ADR-132): the photos show through the Immich proxy.
	await expect(saved.locator('img[src^="/media/immich/"]')).toHaveCount(2);

	await page.goto('/');
	await appReady(page);
	const onHome = page
		.getByTestId('stream')
		.locator('article')
		.filter({ hasText: 'a picnic by the lake, photos from Immich' });
	await expect(onHome.locator('img[src^="/media/immich/"]')).toHaveCount(2);
});

test('the sheet searches the whole library, says when nothing matches, and goes back to the day', async ({
	page
}) => {
	await fromImmichInMenu(page, page.getByRole('button', { name: 'Add photos' }));
	await toNewestDay(page);

	const search = sheet(page).getByRole('searchbox', { name: /^Search Immich/ });
	await search.fill('Lena');
	await search.press('Enter');
	await expect(sheet(page).getByText('Best matches for “Lena”')).toBeVisible();
	// A search spans days, so a tile says the date it was taken, not the time.
	await expect(tiles(page).first()).toHaveAccessibleName('Photo, 1 Sept 2026');

	await search.fill('Zebracorn');
	await search.press('Enter');
	await expect(sheet(page).getByText('Nothing in Immich matches “Zebracorn”.')).toBeVisible();
	await expect(tiles(page)).toHaveCount(0);

	await sheet(page).getByRole('button', { name: 'Clear the search' }).click();
	await expect(dayLine(page)).toContainText(NEWEST_DAY);
	await expect(search).toHaveValue('');
	await expect(tiles(page).first()).toBeVisible();
});

test('a month jumps to a week by its chip, and the tray keeps the ticks across views', async ({
	page
}) => {
	await fromImmichInMenu(page, page.getByRole('button', { name: 'Add photos' }));
	await toNewestDay(page);

	// The demo library holds many photos a day, so August 2026 is several pages of 100.
	await sheet(page).getByRole('button', { name: 'All years' }).click();
	await sheet(page)
		.getByTestId('immich-library-years')
		.getByRole('button', { name: /2026/ })
		.click();
	await sheet(page)
		.getByTestId('immich-library-months')
		.getByRole('button', { name: /August/ })
		.click();
	const month = sheet(page).getByTestId('immich-library-month');
	await expect(month).toBeVisible();
	const weeks = sheet(page).getByTestId('immich-library-weeks');
	await expect(weeks.getByRole('button')).toHaveText([
		'Week 31',
		'Week 32',
		'Week 33',
		'Week 34',
		'Week 35',
		'Week 36'
	]);

	// The last week lies beyond the first pages: the jump reads on until its day is there.
	const lastDay = month.locator('[data-day="2026-08-31"]');
	await expect(lastDay).toHaveCount(0);
	await weeks.getByRole('button', { name: 'Jump to week 36' }).click();
	await expect(lastDay).toBeInViewport();
	await expect(weeks.getByRole('button', { name: 'Jump to week 36' })).toHaveAttribute(
		'aria-current',
		'true'
	);
	await lastDay.getByRole('button').nth(1).click();

	await weeks.getByRole('button', { name: 'Jump to week 32' }).click();
	const earlyDay = month.locator('[data-day="2026-08-03"]');
	await expect(earlyDay).toBeInViewport();
	await earlyDay.getByRole('button').nth(1).click();

	const tray = sheet(page).getByTestId('immich-library-tray');
	await expect(tray.getByRole('button')).toHaveCount(2);
	await expect(sheet(page)).toContainText('2 ticked');

	// A step up to the year keeps the tray; a tap on a thumbnail unticks that photo.
	await sheet(page)
		.getByTestId('immich-library-trail')
		.getByRole('button', { name: '2026' })
		.click();
	await expect(tray.getByRole('button')).toHaveCount(2);
	await tray.getByRole('button', { name: 'Untick photo 1' }).click();
	await expect(tray.getByRole('button')).toHaveCount(1);
	await expect(sheet(page)).toContainText('1 ticked');
	await expect(sheet(page).getByRole('button', { name: 'Add 1 photo', exact: true })).toBeVisible();
});

test('a journal entry takes a photo from Immich through its photo menu', async ({ page }) => {
	await addPerson(page, 'Journa', surname());
	await page.getByRole('link', { name: 'Open journal' }).click();
	await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible();
	await page.getByRole('button', { name: 'Write a moment' }).click();

	await fromImmichInMenu(page, page.getByRole('button', { name: 'Add photos' }));
	await toNewestDay(page);
	await addFirst(page, 1);
	await expect(page.getByTestId('editor-immich-pick')).toHaveCount(1);

	await page
		.getByRole('textbox', { name: 'Moment', exact: true })
		.fill('an entry with a photo from Immich');
	await page.getByRole('button', { name: 'Save moment' }).click();
	const entry = page.locator('article', { hasText: 'an entry with a photo from Immich' });
	await expect(entry.locator('img[src^="/media/immich/"]')).toHaveCount(1);
});

test('a person’s gallery takes a photo from Immich, dated as Immich dates it', async ({ page }) => {
	await addPerson(page, 'Galina', surname());
	await page.getByRole('button', { name: 'Add photos' }).click();
	const form = page.locator('#section-photos form');
	await form.getByTestId('from-immich').click();
	await expect(sheet(page)).toBeVisible();
	await toNewestDay(page);
	await addFirst(page, 1);
	await expect(form.getByTestId('from-immich-count')).toHaveText('1 photo from Immich');

	// No file was picked: the copy alone fills the upload.
	await form.getByRole('button', { name: 'Add', exact: true }).click();
	const grid = page.getByTestId('photo-grid').locator('li[data-source="stella"]');
	await expect(grid).toHaveCount(1);
	await grid.getByRole('button').click();
	await expect(page.getByTestId('photo-lightbox').getByTestId('photo-date')).toHaveText(
		'Taken 1 September 2026'
	);
});

test('a circle’s gallery takes a photo from Immich', async ({ page }) => {
	const name = `Fotokreis ${runLetters()}`;
	await page.goto('/circles');
	await appReady(page);
	await page.getByRole('button', { name: 'New circle' }).click();
	await page.getByLabel('Name').fill(name);
	await page.getByRole('button', { name: 'Create circle' }).click();
	await expect(page.getByRole('heading', { name })).toBeVisible();

	await page.getByRole('button', { name: 'Add photos' }).click();
	const form = page.locator('#photos form');
	await form.getByTestId('from-immich').click();
	await expect(sheet(page)).toBeVisible();
	await toNewestDay(page);
	await addFirst(page, 1);
	await expect(form.getByTestId('from-immich-count')).toHaveText('1 photo from Immich');

	await form.getByRole('button', { name: /^Add \d+ photos?$/ }).click();
	await expect(page.getByTestId('circle-photo-grid').locator('[data-photo-tile]')).toHaveCount(1);
});

test('while a moment saves, its photo menu gives way to a disabled picker, so nothing is picked from Immich meanwhile', async ({
	page
}) => {
	await addPerson(page, 'Wartea', surname());
	await page.getByTestId('identity-actions').getByRole('link', { name: 'Write a moment' }).click();
	const composer = page.getByTestId('story-composer');
	await composer
		.getByRole('textbox', { name: 'What happened with Wartea?' })
		.fill('tea while the save waits');
	await expect(composer.getByRole('button', { name: 'Add photos' })).toBeEnabled();
	let release!: () => void;
	const held = new Promise<void>((resolve) => (release = resolve));
	// Every post waits for the test, a seam rather than a sleep.
	await page.route('**/*', async (route) => {
		if (route.request().method() === 'POST') await held;
		await route.continue();
	});
	await composer.getByRole('button', { name: /^Save/ }).click();

	// The menu's trigger would stay enabled; the plain picker's file input is disabled instead.
	await expect(composer.getByRole('button', { name: 'Add photos' })).toBeDisabled();
	await expect(composer.locator('input[type="file"][aria-label="Add photos"]')).toBeDisabled();
	await expect(page.getByRole('menuitem', { name: 'From Immich' })).toHaveCount(0);
	for (const size of FITTED_SIZES) {
		await page.setViewportSize(size);
		await expectFitsWidth(page);
	}

	release();
	await expect(
		page.locator('#section-story [data-story-item]').filter({ hasText: 'tea while the save waits' })
	).toBeVisible();
});
