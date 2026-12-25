import { expect, test, type Page } from './test';
import { mention, signIn } from './app';
import { atPhoneLooks, expectFitsWidth } from './width';

// Filtering the household stream by what and who (docs/dev/02 §2.22.2); Nina Brunner's entry is stable, as every other spec writes as the admin.

const NINA = 'Nina Brunner';
const NINA_ENTRY = 'sharpened every knife';
const MY_MOMENT = 'oiled the squeaky hinge on the shed door';

const pill = (page: Page) => page.getByRole('button', { name: /^Filter the stream/ });
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Filter the stream' });
const chip = (page: Page, name: string) => dialog(page).getByRole('link', { name, exact: true });
const removeChip = (page: Page, name: string) =>
	page.getByRole('link', { name: `Remove the filter ${name}`, exact: true });
const streamItems = (page: Page) => page.getByTestId('stream').locator('article');

async function openFilter(page: Page): Promise<void> {
	await pill(page).click();
	await expect(dialog(page)).toBeVisible();
}

/** Opens the dialog, takes one choice and waits for the dialog to close over it. */
async function choose(page: Page, name: string): Promise<void> {
	await openFilter(page);
	await chip(page, name).click();
	await expect(dialog(page)).toBeHidden();
}

test.use({ viewport: { width: 1280, height: 800 } });

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('the desktop shows one Filter button and no chip rows', async ({ page }) => {
	await expect(pill(page)).toHaveAccessibleName('Filter the stream');
	await expect(pill(page)).toBeVisible();
	await expect(page.getByTestId('stream-filter')).toHaveCount(0);
	await expect(page.getByRole('navigation', { name: 'Filter the stream' })).toHaveCount(0);
	await expect(dialog(page)).toBeHidden();

	// At the right end of the stream's column, and tall enough for a mouse.
	const button = (await pill(page).boundingBox())!;
	const stream = (await page.getByTestId('stream').boundingBox())!;
	expect(Math.abs(button.x + button.width - (stream.x + stream.width))).toBeLessThanOrEqual(1);
	expect(button.height).toBeGreaterThanOrEqual(32);
});

test('Filter opens a dialog with the kinds, and choosing Moments narrows the stream and closes it', async ({
	page
}) => {
	await openFilter(page);
	// A centred box, at most 32rem wide and rounded on every corner.
	const box = (await dialog(page).boundingBox())!;
	expect(box.width).toBeLessThanOrEqual(512);
	expect(Math.abs(box.x + box.width / 2 - 640)).toBeLessThanOrEqual(1);
	expect(Math.abs(box.y + box.height / 2 - 400)).toBeLessThanOrEqual(1);
	await expect(dialog(page)).toHaveCSS('border-radius', '20px');
	await expectFitsWidth(page);

	await chip(page, 'Moments').click();
	await expect(dialog(page)).toBeHidden();
	await expect(page).toHaveURL(/[?&]kind=moment/);
	await expect(streamItems(page).first()).toContainText('wrote in');
	await expect(streamItems(page).filter({ hasText: 'New person' })).toHaveCount(0);
	await expect(pill(page)).toBeFocused();
});

test('an active filter shows as a chip beside the button and its x clears it', async ({ page }) => {
	await choose(page, 'New people');
	await expect(pill(page)).toHaveAccessibleName('Filter the stream, 1 active');
	const remove = removeChip(page, 'New people');
	await expect(remove).toHaveText('New people');
	expect((await remove.boundingBox())!.height).toBeGreaterThanOrEqual(32);
	expect((await remove.boundingBox())!.x).toBeLessThan((await pill(page).boundingBox())!.x);

	// The chip says it here; the phone's line of names is not repeated.
	await expect(page.getByTestId('stream-filter-names')).toBeHidden();

	await remove.click();
	await expect(page).toHaveURL((url) => url.pathname === '/' && url.search === '');
	await expect(remove).toHaveCount(0);
	await expect(pill(page)).toHaveAccessibleName('Filter the stream');
});

test('a narrowed phone says the names in a line, without removable chips', async ({ page }) => {
	await page.setViewportSize({ width: 412, height: 915 });
	await page.goto('/?kind=moment');
	await expect(page.getByTestId('stream-filter-names')).toHaveText('Moments');
	await expect(removeChip(page, 'Moments')).toHaveCount(0);
});

test('a long name is cut short inside its chip', async ({ page }) => {
	const name = 'w'.repeat(80);
	await page.goto(`/?tag=${name}`);
	const remove = removeChip(page, `#${name}`);
	await expect(remove).toBeVisible();
	const box = (await remove.boundingBox())!;
	const stream = (await page.getByTestId('stream-filter-pill').boundingBox())!;
	expect(box.x).toBeGreaterThanOrEqual(stream.x);
	expect(box.x + box.width).toBeLessThanOrEqual((await pill(page).boundingBox())!.x);
	const cut = await remove
		.locator('span')
		.evaluate((label) => label.scrollWidth > label.clientWidth);
	expect(cut).toBe(true);
});

test('a choice opened in a new tab leaves the box open', async ({ page, context }) => {
	await openFilter(page);
	const opened = context.waitForEvent('page');
	await chip(page, 'Moments').click({ modifiers: ['ControlOrMeta'] });
	await (await opened).close();
	await expect(dialog(page)).toBeVisible();
});

test('a click in the box beside the choices leaves it open', async ({ page }) => {
	await openFilter(page);
	await dialog(page).getByRole('heading', { name: 'Filter the stream' }).click();
	await expect(dialog(page)).toBeVisible();
});

test('All tags is a new page: Tab starts again at its top', async ({ page }) => {
	await openFilter(page);
	await dialog(page).getByRole('link', { name: 'All tags' }).click();
	await expect(page).toHaveURL(/\/tags$/);
	await expect(page.getByTestId('tag-list')).toBeVisible();

	await page.keyboard.press('Tab');
	await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
});

test('Escape closes the dialog and focus is back on the button', async ({ page }) => {
	await pill(page).focus();
	await page.keyboard.press('Enter');
	await expect(dialog(page)).toBeVisible();
	await page.keyboard.press('Tab');
	await expect(chip(page, 'Everything')).toBeFocused();

	await page.keyboard.press('Escape');
	await expect(dialog(page)).toBeHidden();
	await expect(pill(page)).toBeFocused();
});

test('Tab cycles inside the dialog', async ({ page }) => {
	await openFilter(page);
	const done = dialog(page).getByRole('button', { name: 'Done' });
	await done.focus();
	await page.keyboard.press('Tab');
	await expect(chip(page, 'Everything')).toBeFocused();
	await page.keyboard.press('Shift+Tab');
	await expect(done).toBeFocused();
});

test('a click on the backdrop and Done close it, focus back on the button', async ({ page }) => {
	await openFilter(page);
	await page.mouse.click(10, 400);
	await expect(dialog(page)).toBeHidden();
	await expect(pill(page)).toBeFocused();

	await openFilter(page);
	await dialog(page).getByRole('button', { name: 'Done' }).click();
	await expect(dialog(page)).toBeHidden();
	await expect(pill(page)).toBeFocused();
});

for (const size of [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
]) {
	test(`fits ${size.width} px with the choices open`, async ({ page }) => {
		await page.setViewportSize(size);
		await openFilter(page);
		await expectFitsWidth(page);
	});
}

test('does not scroll sideways on a phone with the sheet open, in light and dark', async ({
	page
}) => {
	await openFilter(page);
	await atPhoneLooks(page, async () => {
		await expect(dialog(page)).toBeVisible();
		await expect(chip(page, 'Notices')).toBeInViewport({ ratio: 1 });
	});
});

test.describe('on a touch screen as wide as a desktop', () => {
	test.use({ hasTouch: true, isMobile: true });

	test('gives the button and the chip 44 px', async ({ page }) => {
		await choose(page, 'Moments');
		expect((await pill(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
		expect((await removeChip(page, 'Moments').boundingBox())!.height).toBeGreaterThanOrEqual(44);
	});
});

test('narrows the stream to one member, and "You" is the viewer', async ({ page }) => {
	await mention(page, 'Lena', /Lena Brunner/);
	await page.getByLabel('What happened?').pressSequentially(MY_MOMENT);
	await page.getByRole('button', { name: /^Save/ }).click();
	await expect(streamItems(page).first()).toContainText(MY_MOMENT);

	await choose(page, NINA);
	await expect(page).toHaveURL(/[?&]by=/);
	await expect(removeChip(page, NINA)).toBeVisible();
	await expect(streamItems(page).filter({ hasText: NINA_ENTRY })).toHaveCount(1);
	await expect(streamItems(page).filter({ hasText: MY_MOMENT })).toHaveCount(0);

	await choose(page, 'You');
	await expect(streamItems(page).filter({ hasText: MY_MOMENT })).toHaveCount(1);
	await expect(streamItems(page).filter({ hasText: NINA_ENTRY })).toHaveCount(0);
});

test('narrows the stream to one kind, keeps it across a reload, and Back takes it off', async ({
	page
}) => {
	await choose(page, 'New people');
	await expect(page).toHaveURL(/[?&]kind=person/);
	const items = streamItems(page);
	await expect(items.first()).toBeVisible();
	// Every item left is a new person: none of them lacks the badge.
	await expect(items.filter({ hasNotText: 'New person' })).toHaveCount(0);

	await page.reload();
	await expect(removeChip(page, 'New people')).toBeVisible();
	await expect(items.filter({ hasNotText: 'New person' })).toHaveCount(0);

	await choose(page, 'Moments');
	await expect(page).toHaveURL(/[?&]kind=moment/);
	await expect(items.first()).toContainText('wrote in');
	await expect(items.filter({ hasText: 'New person' })).toHaveCount(0);

	await page.goBack();
	await expect(removeChip(page, 'New people')).toBeVisible();
	await expect(items.filter({ hasNotText: 'New person' })).toHaveCount(0);
});

test('says so when nothing matches, and offers the whole stream back', async ({ page }) => {
	// Nina never removed anyone, so her notices are empty in every run.
	await choose(page, NINA);
	// The choices are rebuilt around the member; opening before that would drop her.
	await expect(removeChip(page, NINA)).toBeVisible();
	await choose(page, 'Notices');
	await expect(page).toHaveURL(/kind=notice.*by=|by=.*kind=notice/);
	// The filtered empty state, not the first-run one: only it offers the way back.
	await expect(page.getByText('Nothing here')).toBeVisible();

	await page.getByRole('link', { name: 'Show everything' }).click();
	await openFilter(page);
	await expect(chip(page, 'Everything')).toHaveAttribute('aria-current', 'true');
	await expect(chip(page, 'Everyone')).toHaveAttribute('aria-current', 'true');
	await expect(streamItems(page).first()).toBeVisible();
});
