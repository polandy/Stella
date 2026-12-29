import { expect, test, type Page } from './test';
import { appReady, mention, mentionNew, openPerson, signIn } from './app';
import { LINK, seedHousehold } from './seed';
import { expectFitsWidth, FITTED_SIZES } from './width';

// Moments and the household stream (docs/dev/02 §2.22); its people are absent from the demo, so "Create …" never meets a seeded contact.

/** Six letters no other attempt shares, so a name made from them is this attempt's alone. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

const composerSave = (page: Page) => page.getByRole('button', { name: /^Save/ });

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('captures a moment on an existing person and shows it in the stream', async ({ page }) => {
	await mention(page, 'Lena', /Lena Brunner/);
	await page
		.getByLabel('What happened?')
		.pressSequentially('played the piano piece all the way through');
	await expect(page.getByText('Goes to Lena Brunner’s journal')).toBeVisible();

	await composerSave(page).click();

	const moment = page.locator('article').first();
	await expect(moment).toContainText('You');
	await expect(moment).toContainText('wrote in');
	await expect(moment.getByRole('link', { name: 'Lena Brunner' }).first()).toBeVisible();
	await expect(moment).toContainText('played the piano piece all the way through');
});

test('creates the people it mentions and offers to link the first two', async ({ page }) => {
	await page.getByLabel('What happened?').pressSequentially('Met ');
	await mentionNew(page, 'Zelda');
	await page.getByLabel('What happened?').pressSequentially('and ');
	await mentionNew(page, 'Yorick');
	await page.getByLabel('What happened?').pressSequentially('at the market');

	await composerSave(page).click();

	// The moment is anchored on the first person and lists the second as a mention chip.
	const moment = page.locator('article').first();
	await expect(moment.getByRole('link', { name: 'Zelda' }).first()).toBeVisible();
	await expect(moment).toContainText('at the market');
	await expect(moment.getByRole('link', { name: 'Yorick' }).first()).toBeVisible();

	// The relationship is offered, never guessed: the hint links to the other person's page.
	const hint = page.getByRole('status').filter({ hasText: 'Link Zelda and Yorick?' });
	await expect(hint).toContainText('Link Zelda and Yorick?');
	await hint.getByRole('link', { name: 'Link' }).click();
	await expect(page).toHaveURL(/\/contacts\/[^/?]+\?relate=[^#]+#section-relationships$/);
	await expect(page.locator('#section-relationships')).toBeInViewport();

	// Both people were created inline and are in the stream in their own right; unfiltered, a day's run folds them.
	await page.goto('/?kind=person');
	const added = page.locator('article', { hasText: 'New person' });
	await expect(added.filter({ hasText: 'Zelda' })).toHaveCount(1);
	await expect(added.filter({ hasText: 'Yorick' })).toHaveCount(1);
});

test('asks to link only people who are not linked yet, and not again once they are', async ({
	page
}) => {
	const letters = runLetters();
	const [first, linked, stranger] = [`Ilva${letters}`, `Jorun${letters}`, `Kasimir${letters}`];
	const family = `Zwirn${letters}`;
	const [a, b, c] = [first, linked, stranger].map((name) => `${name} ${family}`);
	await seedHousehold(page, [a, b, c], [{ from: a, to: b, type: LINK.friendOf }]);
	await page.goto('/');
	await appReady(page);
	const field = page.getByLabel('What happened?');
	const hint = page.getByRole('status').filter({ hasText: /^Link / });
	const moment = page.locator('article').first();
	const save = async (names: readonly string[], words: string) => {
		for (const name of names) {
			await mention(page, name, new RegExp(`^${name}`));
			await field.pressSequentially('and ');
		}
		await field.pressSequentially(words);
		await composerSave(page).click();
		await expect(moment).toContainText(words);
		await expect(field).toHaveValue('');
	};

	await save([first, linked], 'flew a kite');
	await expect(hint).toHaveCount(0);

	await save([first, linked, stranger], 'baked bread');
	await expect(hint).toContainText(`Link ${a} and ${c}?`);
	const asked = page.url();

	await hint.getByRole('link', { name: 'Link' }).click();
	const form = page
		.locator('#section-relationships form')
		.filter({ has: page.locator('select[name=typeChoice]') });
	await form.locator('select[name=typeChoice]').selectOption({ label: 'Friend of' });
	await form.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(page.getByTestId('relationship-list').locator('li', { hasText: c })).toBeVisible();

	// The address still names the pair, as a reload of it would.
	await page.goto(asked);
	await appReady(page);
	// The new link's own row heads the stream now.
	const written = page
		.locator('article')
		.filter({ hasText: first })
		.filter({ hasText: 'baked bread' });
	await expect(written).toBeVisible();
	await expect(hint).toHaveCount(0);
});

test('keeps a private moment marked as private', async ({ page }) => {
	await page.getByText('Shared', { exact: true }).click();
	await expect(page.getByText('Private', { exact: true })).toBeVisible();

	await page.getByLabel('What happened?').pressSequentially('Coffee with ');
	await mentionNew(page, 'Quill');
	await page.getByLabel('What happened?').pressSequentially('about the surprise party');

	await composerSave(page).click();

	const moment = page.locator('article').first();
	await expect(moment).toContainText('private');
	// Blurred on its author's screen, the words not on the page, until asked for (§2.10.1).
	await expect(moment).not.toContainText('about the surprise party');
	await moment.getByRole('button', { name: 'Private moment, hidden. Show' }).click();
	await expect(moment).toContainText('about the surprise party');
});

test('asks who a moment that mentions nobody is about, and saves nothing yet', async ({ page }) => {
	await page.getByLabel('What happened?').pressSequentially('Nice day today');
	await composerSave(page).click();

	await expect(page.getByTestId('about-question')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByLabel('What happened?')).toHaveValue('Nice day today');
	await expect(page.locator('article', { hasText: 'Nice day today' })).toHaveCount(0);
});

test('says why Save is off when there are photos but no words, then no person', async ({
	page
}) => {
	const saveHint = page.getByTestId('save-hint');
	// An empty field needs no telling.
	await expect(saveHint).toHaveCount(0);

	// Immich is on in this suite, so *Add photos* is a menu (docs/dev/02 §2.24.9).
	await page.getByRole('button', { name: 'Add photos' }).click();
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('menuitem', { name: 'From this device' }).click();
	await (
		await chooser
	).setFiles({ name: 'lake.png', mimeType: 'image/png', buffer: Buffer.from('not decoded here') });
	await expect(page.getByTestId('photo-count')).toHaveText('1');

	await expect(saveHint).toHaveText('Write what happened first');
	await expect(composerSave(page)).toBeDisabled();

	await page.getByLabel('What happened?').pressSequentially('Nice day at the lake with ');
	await expect(saveHint).toHaveCount(0);
	await expect(composerSave(page)).toBeEnabled();

	await mention(page, 'Lena', /Lena Brunner/);
	await expect(saveHint).toHaveCount(0);
	await expect(page.getByText('Goes to Lena Brunner’s journal')).toBeVisible();
	await expect(composerSave(page)).toBeEnabled();
});

test('adds a second moment about the same person that day to the first, keeping both', async ({
	page
}) => {
	await mentionNew(page, 'Ulric');
	await page.getByLabel('What happened?').pressSequentially('repotted the ferns');
	await composerSave(page).click();
	await expect(page.locator('article').first()).toContainText('repotted the ferns');

	// Exact: the shared suite database also holds a Gina Ulrich.
	await mention(page, 'Ulric', /^Ulric$/);
	await page.getByLabel('What happened?').pressSequentially('phoned, ');
	await mentionNew(page, 'Vesna');
	await page.getByLabel('What happened?').pressSequentially('sends her love');
	await composerSave(page).click();
	// The entry the moment joined rises to the top, above Vesna's "New person" item.
	const top = page.locator('article').first();
	await expect(top).toContainText('sends her love');
	await expect(top).toContainText('repotted the ferns');

	// One day slot, one entry: the earlier moment is still there beside the later one.
	await openPerson(page, /\bUlric\b/);
	await page.getByRole('link', { name: 'Open journal' }).click();
	await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible();
	await appReady(page);
	const entries = page.locator('article', { hasText: 'repotted the ferns' });
	await expect(entries).toHaveCount(1);
	await expect(entries).toContainText('sends her love');

	// The second moment's mention joined the entry, so it shows on Vesna's page too.
	await openPerson(page, /Vesna/);
	await expect(page.getByTestId('mentioned-in').locator('a[data-kind="journal"]')).toHaveCount(1);
});

test('keeps the field as sent while the save is on its way, so no word typed meanwhile is lost', async ({
	page
}) => {
	let release!: () => void;
	const held = new Promise<void>((resolve) => (release = resolve));
	// Every post waits for the test, a seam rather than a sleep.
	await page.route('**/*', async (route) => {
		if (route.request().method() === 'POST') await held;
		await route.continue();
	});
	const field = page.getByLabel('What happened?');
	// A person of its own: a moment on a seeded one would change what other specs find.
	await mentionNew(page, `Tartina${runLetters()}`);
	await field.pressSequentially('baked a plum tart');
	const sent = await field.inputValue();
	await composerSave(page).click();

	await expect(field).toHaveAttribute('readonly', '');
	await expect(page.getByLabel('Add photos')).toBeDisabled();
	await field.click();
	await page.keyboard.type(' and then a second one for the neighbours');
	await expect(field).toHaveValue(sent);
	for (const size of FITTED_SIZES) {
		await page.setViewportSize(size);
		await expectFitsWidth(page);
	}

	release();
	await expect(page.locator('article').first()).toContainText('baked a plum tart');
	await expect(field).toHaveValue('');
	await expect(field).not.toHaveAttribute('readonly');
});
