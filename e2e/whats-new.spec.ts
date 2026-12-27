import { rmSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from './test';
import { appReady, mention, signIn } from './app';
import { atPhoneLooks, expectFitsWidth, FITTED_SIZES } from './width';

// What an update brought (docs/dev/09 §9.4). The server reads its version and text from this file while it exists (`STELLA_FIXED_BUILD`), so an update is a write.

const BUILD = 'data/e2e/build.json';

const news = (version: string, points: [en: string, de: string][]) =>
	[
		`## ${version}`,
		'### en',
		...points.map(([en]) => `- **${en}.** How ${en} works. \`Settings > About\``),
		'### de',
		...points.map(([, de]) => `- **${de}.** So geht ${de}. \`Einstellungen > Über Stella\``),
		''
	].join('\n');

/** Every run counts up from here, as the member's seen version never goes back. */
let major = 100;
/** A version of this test's own line: `v(2)` is above `v(1)`. */
const v = (patch: number) => `${major}.0.${patch}`;

const releases = () =>
	[
		`# What's new\nlanguages: en, de\nsince: ${v(1)}\n`,
		news(v(12), [['Point twelve', 'Punkt zwölf']]),
		`## ${v(11)}\nnothing visible: upkeep\n`,
		news(v(10), [
			['Point ten', 'Punkt zehn'],
			['Second of ten', 'Zweiter von zehn'],
			['Third of ten', 'Dritter von zehn'],
			['Fourth of ten', 'Vierter von zehn']
		]),
		news(v(3), [['Point three', 'Punkt drei']]),
		news(v(2), [['Point two', 'Punkt zwei']]),
		news(v(1), [['Point one', 'Punkt eins']])
	].join('\n');

function run(version: string): void {
	writeFileSync(BUILD, JSON.stringify({ version, whatsNew: releases() }));
}

const card = (page: Page) => page.getByTestId('whats-new-card');
const gotIt = (page: Page) => card(page).getByRole('button', { name: 'Got it' });
const stored = (page: Page) =>
	page.waitForResponse((response) => response.url().includes('/closeNews') && response.ok());

async function openHome(page: Page): Promise<void> {
	await page.goto('/');
	await appReady(page);
}

/** The member has seen `from`; then `to` is rolled out and Home opened. */
async function update(page: Page, from: string, to: string): Promise<void> {
	run(from);
	await page.goto('/settings/whats-new');
	await expect(page.getByRole('heading', { name: 'What’s new?' })).toBeVisible();
	run(to);
	await openHome(page);
}

test.beforeAll(() => {
	// A worker started anew after a failure must not count from the bottom again.
	major += test.info().workerIndex * 1000;
});
test.beforeEach(async ({ page }) => {
	major++;
	await signIn(page);
});
test.afterEach(() => rmSync(BUILD, { force: true }));

test('first use shows nothing, and the next update does', async ({ browser, page }) => {
	await page.goto('/settings/members');
	await appReady(page);
	await page.getByRole('button', { name: 'Create invitation link' }).click();
	const link = await page.getByTestId('invite-link').getByRole('textbox').inputValue();

	run(v(1));
	const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
	const fresh = await context.newPage();
	await fresh.goto(link);
	await fresh.getByLabel('Your name').fill('Newcomer');
	await fresh.getByLabel('Email').fill(`newcomer-${major}@example.test`);
	await fresh.getByLabel('Password').fill('a-good-passphrase');
	await fresh.getByRole('button', { name: 'Create account' }).click();
	await expect(fresh.getByRole('heading', { name: 'What happened?' })).toBeVisible();
	await expect(card(fresh)).toHaveCount(0);

	run(v(2));
	await fresh.reload();
	await expect(card(fresh)).toContainText('Point two');
	await expect(card(fresh)).not.toContainText('Point one');
	await context.close();
});

test('an update stands on Home until Got it, and does not come back', async ({ page }) => {
	await update(page, v(1), v(2));
	await expect(card(page).getByRole('heading', { name: `New in Stella ${v(2)}` })).toBeVisible();
	await expect(card(page)).toContainText('How Point two works.');
	await expect(card(page)).not.toContainText('Point one');
	// Drawn is not seen, and it never takes the focus.
	expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
	await page.reload();
	await appReady(page);
	await expect(card(page)).toBeVisible();

	const saved = stored(page);
	await gotIt(page).click();
	await expect(card(page)).toHaveCount(0);
	await expect(page.locator('#content')).toBeFocused();
	await saved;
	await openHome(page);
	await expect(card(page)).toHaveCount(0);
});

test('Escape closes it at rest, but not from the text field or under a dialog', async ({
	page
}) => {
	await update(page, v(1), v(2));
	await expect(card(page)).toBeVisible();
	await page.getByLabel('What happened?').focus();
	await page.keyboard.press('Escape');
	await page.keyboard.press('ControlOrMeta+k');
	const palette = page.getByRole('dialog').filter({ visible: true });
	await expect(palette).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(palette).toHaveCount(0);
	await expect(card(page)).toBeVisible();

	const saved = stored(page);
	await gotIt(page).focus();
	await page.keyboard.press('Escape');
	await expect(card(page)).toHaveCount(0);
	await expect(page.locator('#content')).toBeFocused();
	await saved;
	await openHome(page);
	await expect(card(page)).toHaveCount(0);
});

test('skipped versions stand newest first, three at most', async ({ page }) => {
	await update(page, v(1), v(12));
	await expect(card(page).getByRole('heading', { level: 3 })).toHaveText([
		`Stella ${v(12)}`,
		`Stella ${v(10)}`,
		`Stella ${v(3)}`
	]);
	await expect(card(page)).toContainText(`3 versions, ${v(3)} to ${v(12)}`);
	await expect(card(page).getByRole('listitem')).toHaveText([
		/^\s*Point twelve\s*How Point twelve works\.\s*Settings > About\s*$/,
		/^\s*Point ten\s*$/,
		/^\s*Second of ten\s*$/,
		/^\s*Third of ten\s*$/,
		/^\s*Point three\s*$/
	]);
});

test('a rollback shows nothing, nor does the update after it', async ({ page }) => {
	await update(page, v(2), v(1));
	await expect(card(page)).toHaveCount(0);
	run(v(2));
	await openHome(page);
	await expect(card(page)).toHaveCount(0);
	// The positive control: the next real update does show.
	run(v(3));
	await openHome(page);
	await expect(card(page)).toContainText('Point three');
});

test('a release without points shows nothing', async ({ page }) => {
	await update(page, v(10), v(11));
	await expect(card(page)).toHaveCount(0);
});

test('the full list opens from the card and counts as seen, but a hover does not', async ({
	page
}) => {
	await update(page, v(3), v(10));
	const all = card(page).getByRole('link', { name: 'All news' });
	const asked: string[] = [];
	page.on('request', (request) => asked.push(new URL(request.url()).pathname));
	await all.hover();
	// A link that does preload, hovered after it: its request says a preload had its chance.
	const preloaded = page.waitForRequest((request) => request.url().includes('/settings/__data'));
	await page.getByRole('link', { name: 'Settings', exact: true }).first().hover();
	await preloaded;
	expect(asked.filter((path) => path.startsWith('/settings/whats-new'))).toEqual([]);
	await openHome(page);
	await expect(card(page)).toBeVisible();

	await all.click();
	await expect(page.getByRole('heading', { level: 2 })).toHaveText([
		`Stella ${v(10)}`,
		`Stella ${v(3)}`,
		`Stella ${v(2)}`,
		`Stella ${v(1)}`
	]);
	await expect(page.locator('#content')).toContainText('Fourth of ten');
	await expect(page.getByText('This version', { exact: true })).toHaveCount(1);
	await openHome(page);
	await expect(card(page)).toHaveCount(0);
});

test('the list is reached from the version number, in German too', async ({ page }) => {
	run(v(1));
	await page.goto('/settings');
	await page.locator('button[name="locale"][value="de"]').click();
	await page.getByRole('link', { name: /^Was ist neu\?/ }).click();
	await expect(page.getByRole('heading', { name: 'Was ist neu?' })).toBeVisible();
	await expect(page.locator('#content')).toContainText('So geht Punkt eins.');
	await page.goto('/settings');
	await page.locator('button[name="locale"][value="en"]').click();
	await expect(page.getByRole('heading', { name: 'About' })).toBeVisible();
});

test('a build without news has an empty list that says so', async ({ page }) => {
	writeFileSync(BUILD, JSON.stringify({ version: v(1), whatsNew: 'not a release text' }));
	await page.goto('/settings/whats-new');
	await expect(page.getByText('No news yet')).toBeVisible();
	await openHome(page);
	await expect(card(page)).toHaveCount(0);
});

test('waits while the composer was asked for or holds a draft', async ({ page }) => {
	await update(page, v(1), v(2));
	await expect(card(page)).toBeVisible();
	await page.goto('/?compose');
	await appReady(page);
	await expect(card(page)).toHaveCount(0);

	await openHome(page);
	await mention(page, 'Lena', /Lena Brunner/);
	await page.getByLabel('What happened?').pressSequentially('half a thought');
	await expect(card(page)).toBeVisible();
	await page.getByRole('link', { name: 'People' }).first().click();
	await expect(page.getByRole('heading', { name: 'People', exact: true })).toBeVisible();
	await page.goBack();
	await expect(page.getByLabel('What happened?')).toHaveValue(/half a thought/);
	await expect(card(page)).toHaveCount(0);
});

test('waits while a moment is kept on this device', async ({ page, context }) => {
	await update(page, v(1), v(2));
	await expect(card(page)).toBeVisible();
	await context.setOffline(true);
	await mention(page, 'Lena', /Lena Brunner/);
	await page.getByLabel('What happened?').pressSequentially('kept beside the news');
	await page.getByRole('button', { name: /^Save/ }).click();
	const kept = page.getByTestId('outbox').locator('article');
	await expect(kept).toContainText('Not sent yet');
	await expect(card(page)).toHaveCount(0);

	await kept.getByRole('button', { name: 'Discard' }).click();
	await kept.getByRole('button', { name: 'Discard for good' }).click();
	await expect(page.getByTestId('outbox')).toHaveCount(0);
	// It would push the stream down now, so it waits for the next visit.
	await expect(card(page)).toHaveCount(0);
	await context.setOffline(false);
	await openHome(page);
	await expect(card(page)).toBeVisible();
});

test('is said once by a screen reader, not again on the way back to Home', async ({ page }) => {
	await update(page, v(1), v(2));
	const status = card(page).getByRole('status');
	await expect(status).toHaveText(`Stella was updated to ${v(2)}. What is new is on this page.`);
	await page.getByRole('link', { name: 'People' }).first().click();
	await expect(page.getByRole('heading', { name: 'People', exact: true })).toBeVisible();
	await page.getByRole('link', { name: 'Home' }).first().click();
	await expect(card(page)).toBeVisible();
	await expect(status).toHaveText('');
});

test('is in the page as the server sends it, so nothing jumps', async ({ page }) => {
	await update(page, v(1), v(2));
	const html = await (await page.request.get('/')).text();
	expect(html).toContain(`New in Stella ${v(2)}`);
});

test('fits every width, and a phone shows titles only', async ({ page }) => {
	await update(page, v(1), v(12));
	const sentence = card(page).getByText('How Point twelve works.');
	await atPhoneLooks(page, async () => {
		await expect(card(page)).toBeVisible();
		await expect(sentence).toBeHidden();
	});
	for (const size of FITTED_SIZES) {
		await page.setViewportSize(size);
		await expectFitsWidth(page);
	}
	await expect(sentence).toBeVisible();
	for (const path of ['/settings/whats-new', '/settings']) {
		await page.goto(path);
		await atPhoneLooks(page, async () => {
			await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		});
		for (const size of FITTED_SIZES) {
			await page.setViewportSize(size);
			await expectFitsWidth(page);
		}
	}
});

test.describe('with motion', () => {
	test.use({ contextOptions: { reducedMotion: 'no-preference' } });

	test('folds away on a phone and leaves the page as it is without the notice', async ({
		page
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await update(page, v(1), v(2));
		const saved = stored(page);
		await gotIt(page).click();
		await expect(card(page)).toHaveCount(0);
		const top = () =>
			page.getByTestId('this-week').evaluate((el) => el.getBoundingClientRect().top);
		const folded = await top();
		await saved;
		await openHome(page);
		await expect(card(page)).toHaveCount(0);
		expect(Math.abs((await top()) - folded)).toBeLessThanOrEqual(1);
	});
});
