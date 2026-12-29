import { expect, test, type Page } from './test';
import { appReady, mention, openPerson, signIn } from './app';
import { LOCALE_COOKIE } from '../src/lib/i18n/locales';
import { DEMO_TOO_SLOW_CUE } from '../src/lib/server/assistant/demo-model';
import { seedHousehold } from './seed';
import { atPhoneLooks, expectFitsWidth } from './width';

// Saying who a moment is about without an @ (docs/dev/02 §2.22.1), with demo people.

const PHONE = { width: 412, height: 915 };
const DESKTOP = { width: 1280, height: 720 };

const composer = (page: Page) => page.locator('form:has([data-moment-body])');
const field = (page: Page) => page.locator('[data-moment-body]');
const line = (page: Page) => page.locator('[data-anchor]');
const save = (page: Page) => page.getByTestId('composer-save');
const suggestion = (page: Page, name: string) =>
	page.getByRole('button', { name: `Add ${name} to the moment` });

async function openHome(page: Page, size: { width: number; height: number }): Promise<void> {
	await page.setViewportSize(size);
	await page.goto(size.width < 768 ? '/?compose' : '/');
	await expect(field(page)).toBeVisible();
	await appReady(page);
}

// Invented people: one private, a private namesake of a shared one, two shared namesakes.
const PRIVATE = 'Ottokar Amsler';
const UNSEEN = ['Dorli Amsler', 'Dorli Zumstein'] as const;
const TWINS = ['Berti Amsler', 'Berti Zumstein'] as const;

const chips = (page: Page) => page.getByRole('group', { name: 'People in this moment' });
const remove = (page: Page, name: string) =>
	composer(page).getByRole('button', { name: `Remove ${name}` });
const suggestions = (page: Page) => page.locator('[data-suggestion]');

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('sets up private people and namesakes', async ({ page }) => {
	await seedHousehold(
		page,
		[PRIVATE, ...UNSEEN, ...TWINS],
		[],
		{},
		[],
		[],
		[],
		{},
		{},
		{},
		{},
		{},
		[PRIVATE, UNSEEN[1]]
	);
});

test('a private person is offered in a private moment only, and holds back a shared one', async ({
	page
}) => {
	await openHome(page, DESKTOP);
	await field(page).pressSequentially('Ottokar came by');
	await expect(line(page)).toContainText('nobody yet');
	await expect(suggestions(page)).toHaveCount(0);

	await page.getByText('Shared', { exact: true }).click();
	await suggestion(page, PRIVATE).click();
	await expect(save(page)).toBeEnabled();

	await page.getByText('Private', { exact: true }).click();
	await expect(remove(page, PRIVATE)).toBeVisible();
	await expect(page.getByText(`${PRIVATE} is private to you`)).toBeVisible();
	await expect(save(page)).toBeDisabled();
});

test('a namesake the audience cannot see still keeps a first name from being guessed', async ({
	page
}) => {
	await openHome(page, DESKTOP);
	await field(page).pressSequentially('Dorli came by');
	await expect(line(page)).toContainText('nobody yet');
	await expect(suggestions(page)).toHaveCount(0);

	await field(page).fill('Dorli Amsler came by');
	await expect(suggestion(page, UNSEEN[0])).toHaveText('Dorli');
});

test('suggestions sharing a first name read the whole name', async ({ page }) => {
	await openHome(page, DESKTOP);
	await field(page).pressSequentially(`${TWINS[0]} and ${TWINS[1]} sang`);
	await expect(suggestions(page)).toHaveText([...TWINS]);
});

test('whom an @ names is not offered again, and a chip beside it only adds', async ({ page }) => {
	await openHome(page, DESKTOP);
	await mention(page, 'Rosa', /Rosa Brunner/);
	await mention(page, 'Corinne', /Corinne Keller/);
	await field(page).pressSequentially('Rosa, Corinne and Nadia swam');
	await expect(suggestions(page)).toHaveText(['Nadia']);

	await suggestions(page).click();
	await expect(remove(page, 'Nadia Brunner-Rossi')).toBeVisible();
	await expect(chips(page)).toContainText('Rosa Brunner-Aebi');
	await expect(remove(page, 'Rosa Brunner-Aebi')).toHaveCount(0);
	await expect(page.getByText(/^Goes to Rosa Brunner-Aebi’s journal/)).toBeVisible();
});

test('a chip left after its @ is deleted takes the moment', async ({ page }) => {
	await openHome(page, DESKTOP);
	await mention(page, 'Corinne', /Corinne Keller/);
	await field(page).pressSequentially('and Nadia');
	await suggestions(page).click();

	const text = 'a walk by the river after the mention went';
	await field(page).fill(text);
	await expect(page.getByText('Goes to Nadia Brunner-Rossi’s journal')).toBeVisible();
	await save(page).click();

	const moment = page.locator('article', { hasText: text });
	await expect(moment.getByRole('link', { name: 'Nadia Brunner-Rossi' }).first()).toBeVisible();
});

test('tabbing out of the empty composer puts the line away', async ({ page }) => {
	await openHome(page, DESKTOP);
	await field(page).click();
	await expect(line(page)).toContainText('nobody yet');

	// Back past Focus onto + Person, still inside the composer.
	await page.keyboard.press('Shift+Tab');
	await expect(page.getByRole('button', { name: 'Focus', exact: true })).toBeFocused();
	await page.keyboard.press('Shift+Tab');
	await expect(
		page.getByRole('button', { name: 'Add someone this moment is about' })
	).toBeFocused();
	await expect(line(page)).toContainText('nobody yet');
	await page.keyboard.press('Shift+Tab');
	await expect(line(page)).toHaveCount(0);
});

for (const [layout, size] of [
	['phone', PHONE],
	['desktop', DESKTOP]
] as const) {
	test(`${layout}: a name in the sentence is offered, and a tap makes it saveable`, async ({
		page
	}) => {
		await openHome(page, size);
		const text = `Corinne brought a ${layout} plum cake`;
		await field(page).pressSequentially(text);
		await expect(line(page)).toContainText('About');
		// Nothing to say: pressing Save asks who it is about.
		await expect(save(page)).toBeEnabled();
		await expect(page.getByTestId('save-hint')).toHaveCount(0);

		await suggestion(page, 'Corinne Keller').click();
		await expect(suggestion(page, 'Corinne Keller')).toHaveCount(0);
		await expect(page.getByText('Goes to Corinne Keller’s journal')).toBeVisible();
		await expect(save(page)).toBeEnabled();

		// The chip comes off again, and the offer is back.
		await composer(page).getByRole('button', { name: 'Remove Corinne Keller' }).click();
		await expect(page.getByText('Goes to Corinne Keller’s journal')).toHaveCount(0);
		await suggestion(page, 'Corinne Keller').click();
		await save(page).click();

		const moment = page.locator('article', { hasText: text });
		await expect(moment.getByRole('link', { name: 'Corinne Keller' }).first()).toBeVisible();
	});

	test(`${layout}: with no known name, + Person opens the picker`, async ({ page }) => {
		await openHome(page, size);
		await field(page).pressSequentially('a quiet afternoon');
		await expect(line(page)).toContainText('nobody yet');

		await page.getByRole('button', { name: 'Add someone this moment is about' }).click();
		await expect(page.getByTestId('person-search-listbox')).toBeVisible();
		await page.getByRole('option', { name: 'Corinne Keller' }).click();
		await expect(line(page)).toContainText('Corinne Keller');
		await expect(line(page)).not.toContainText('nobody yet');
		await expect(save(page)).toBeEnabled();
	});
}

test('the line waits for the composer to be used', async ({ page }) => {
	await openHome(page, DESKTOP);
	await expect(line(page)).toHaveCount(0);
	// A button of the bar brings no line, which would move it from under the pointer.
	await page.getByRole('button', { name: 'Add photos' }).click();
	await expect(page.getByRole('menuitem', { name: 'From this device' })).toBeVisible();
	await expect(line(page)).toHaveCount(0);
	await page.keyboard.press('Escape');
	await field(page).click();
	await expect(line(page)).toContainText('nobody yet');
	await page.getByRole('heading').first().click();
	await expect(line(page)).toHaveCount(0);
});

test('three suggestions fit every width, light and dark', async ({ page }) => {
	await openHome(page, PHONE);
	await field(page).pressSequentially('Corinne, Rosa and Nadia went swimming');
	await expect(page.locator('[data-suggestion]')).toHaveCount(3);

	await atPhoneLooks(page, async () => {
		await expect(page.locator('[data-suggestion]')).toHaveCount(3);
		for (const chip of await page.locator('[data-suggestion]').all())
			await expect(chip).toBeInViewport({ ratio: 1 });
	});
	for (const size of [
		{ width: 360, height: 800 },
		{ width: 390, height: 844 },
		{ width: 1194, height: 834 }
	]) {
		await page.setViewportSize(size);
		await expect(page.locator('[data-suggestion]')).toHaveCount(3);
		await expectFitsWidth(page);
	}
});

const question = (page: Page) => page.getByTestId('about-question');
const nameField = (page: Page) => question(page).getByRole('combobox', { name: 'Type a name…' });
const addNew = (page: Page) => question(page).getByRole('button', { name: 'Add as a new person' });

/** Six letters no other attempt shares. */
const letters = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');

async function writeAndSave(page: Page, text: string): Promise<void> {
	await field(page).fill(text);
	await save(page).click();
	await expect(question(page)).toBeVisible();
}

for (const [layout, size] of [
	['phone', PHONE],
	['desktop', DESKTOP]
] as const) {
	test(`${layout}: Save as a moment about nobody asks, and choosing a person saves it`, async ({
		page
	}) => {
		await openHome(page, size);
		const text = `a long walk ${letters()}`;
		await field(page).fill(text);
		await expect(save(page)).toHaveText(/Save as a moment/);
		await save(page).click();
		await expect(nameField(page)).toBeFocused();
		await expect(question(page).getByRole('heading', { name: 'Who is it about?' })).toBeVisible();
		await expect(question(page).getByText('In your text:')).toHaveCount(0);

		await nameField(page).fill('Corinne Kel');
		await question(page).getByRole('option', { name: 'Corinne Keller' }).click();
		await expect(question(page)).toHaveCount(0);
		const moment = page.locator('article', { hasText: text });
		await expect(moment.getByRole('link', { name: 'Corinne Keller' }).first()).toBeVisible();
	});

	test(`${layout}: Escape, Cancel and the backdrop close the question and keep the text`, async ({
		page
	}) => {
		await openHome(page, size);
		const text = `nobody yet ${letters()}`;
		for (const close of [
			() => page.keyboard.press('Escape'),
			() => question(page).getByRole('button', { name: 'Cancel' }).click(),
			() => page.mouse.click(5, 5)
		]) {
			await writeAndSave(page, text);
			await close();
			await expect(question(page)).toHaveCount(0);
			await expect(field(page)).toHaveValue(text);
			await expect(save(page)).toBeFocused();
		}
		await expect(page.locator('article', { hasText: text })).toHaveCount(0);
	});
}

test('the arrow keys and Enter choose among the matches', async ({ page }) => {
	await openHome(page, DESKTOP);
	const text = `keys only ${letters()}`;
	await writeAndSave(page, text);
	await nameField(page).fill('Brunner');
	const options = question(page).getByRole('option');
	const second = (await options.nth(1).getAttribute('data-name'))!;
	await nameField(page).press('ArrowDown');
	await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
	await nameField(page).press('Enter');
	await expect(question(page)).toHaveCount(0);
	const moment = page.locator('article', { hasText: text });
	await expect(moment.getByRole('link', { name: second }).first()).toBeVisible();
});

test('offers the names in the text and the people opened last', async ({ page }) => {
	await openHome(page, DESKTOP);
	await writeAndSave(page, 'sang all evening');
	await expect(question(page).getByText('Recently opened')).toHaveCount(0);
	await page.keyboard.press('Escape');

	await openPerson(page, 'Lena Brunner');
	await openHome(page, DESKTOP);
	const text = `Corinne sang ${letters()}`;
	await writeAndSave(page, text);
	await expect(question(page).getByText('Recently opened')).toBeVisible();
	await expect(question(page).getByRole('button', { name: 'Lena Brunner' })).toBeVisible();
	await expect(question(page).getByText('In your text:')).toBeVisible();

	await question(page).getByRole('button', { name: 'Add Corinne Keller to the moment' }).click();
	await expect(question(page)).toHaveCount(0);
	const moment = page.locator('article', { hasText: text });
	await expect(moment.getByRole('link', { name: 'Corinne Keller' }).first()).toBeVisible();
});

test('a person opened last saves the moment with one tap', async ({ page }) => {
	await openPerson(page, 'Lena Brunner');
	await openHome(page, DESKTOP);
	const text = `tea ${letters()}`;
	await writeAndSave(page, text);
	await question(page).getByRole('button', { name: 'Lena Brunner' }).click();
	const moment = page.locator('article', { hasText: text });
	await expect(moment.getByRole('link', { name: 'Lena Brunner' }).first()).toBeVisible();
});

test('a private person chosen for a shared moment holds it back', async ({ page }) => {
	await openHome(page, DESKTOP);
	const text = `a quiet call ${letters()}`;
	await writeAndSave(page, text);
	await nameField(page).fill(PRIVATE);
	await question(page).getByRole('option', { name: PRIVATE }).click();
	await expect(question(page)).toHaveCount(0);
	await expect(page.getByTestId('save-hint')).toContainText(`${PRIVATE} is private to you`);
	await expect(save(page)).toBeDisabled();
	await expect(field(page)).toHaveValue(text);
	await expect(page.locator('article', { hasText: text })).toHaveCount(0);
});

test('saving without the assistant after it failed asks too', async ({ page }) => {
	await openHome(page, DESKTOP);
	await field(page).fill(`a picnic ${letters()} ${DEMO_TOO_SLOW_CUE}`);
	await page.getByTestId('sort-it-out').click();
	const failed = page.getByTestId('sort-failed');
	await failed.getByRole('button', { name: 'Save as a moment' }).click();
	await expect(question(page)).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(failed.getByRole('button', { name: 'Save as a moment' })).toBeFocused();
});

test('Continue never asks, and its preview with nobody named asks on Save', async ({ page }) => {
	await openHome(page, DESKTOP);
	const text = `a picnic ${letters()}`;
	await field(page).fill(text);
	await page.getByTestId('sort-it-out').click();
	await expect(page.getByTestId('proposal-moment-row')).toContainText(
		'Mention someone to keep the moment.'
	);
	await expect(question(page)).toHaveCount(0);

	await expect(save(page)).toHaveText(/^\s*Save/);
	await save(page).click();
	await nameField(page).fill('Noah');
	await question(page).getByRole('option', { name: /Noah/ }).first().click();
	await expect(page.locator('article', { hasText: text })).toBeVisible();
});

test('saving an asked question as a moment asks too', async ({ page }) => {
	await openHome(page, DESKTOP);
	await field(page).fill('What about Noah?');
	await page.getByTestId('sort-it-out').click();
	await page.getByTestId('answer-save').click();
	await expect(question(page)).toBeVisible();
});

test('editing a kept moment that names nobody any more asks, offline', async ({
	page,
	context
}) => {
	await openHome(page, DESKTOP);
	await context.setOffline(true);
	const text = `fed the ducks ${letters()}`;
	await mention(page, 'Lena', /Lena Brunner/);
	await field(page).pressSequentially(text);
	await save(page).click();
	const kept = page.getByTestId('outbox').locator('article').filter({ hasText: text });
	await expect(kept).toContainText('Not sent yet');
	await kept.getByRole('button', { name: 'Edit' }).click();
	await expect(field(page)).toHaveValue(new RegExp(text));

	await field(page).fill(text);
	await field(page).press('ControlOrMeta+Enter');
	await expect(question(page)).toBeVisible();
	await nameField(page).fill(`Nobodyatall${letters()}`);
	await expect(question(page).getByText('Nobody matches.')).toBeVisible();
	// The person form would stand where the kept moment is being edited.
	await expect(addNew(page)).toHaveCount(0);
	await nameField(page).fill('Corinne');
	await question(page).getByRole('option', { name: 'Corinne Keller' }).click();
	await expect(question(page)).toHaveCount(0);
	// The edit is saved: the field is empty for the next moment, the kept one is still waiting.
	await expect(field(page)).toHaveValue('');
	await expect(kept).toContainText('Not sent yet');
	await context.setOffline(false);
	await expect(page.getByTestId('outbox')).toHaveCount(0);
	const moment = page.locator('article', { hasText: text });
	await expect(moment.getByRole('link', { name: 'Corinne Keller' }).first()).toBeVisible();
});

test('a name nobody has offers a new person, the text kept', async ({ page }) => {
	await openHome(page, DESKTOP);
	const text = `met somebody ${letters()}`;
	await writeAndSave(page, text);
	await expect(addNew(page)).toHaveCount(0);
	await nameField(page).fill(`zora ${letters()}berg`);
	await expect(question(page).getByText('Nobody matches.')).toBeVisible();
	await addNew(page).click();

	const form = page.getByTestId('quick-form');
	await expect(form.getByLabel('First name')).toHaveValue('Zora');
	await expect(form.getByLabel('Last name')).toHaveValue(/^[A-Z][a-z]+berg$/);
	await form.getByRole('button', { name: 'Cancel' }).click();
	await expect(field(page)).toHaveValue(text);
});

test('the question fits a phone, light and dark', async ({ page }) => {
	// From the desktop: a phone's open sheet covers the way to People.
	await openHome(page, DESKTOP);
	await openPerson(page, 'Lena Brunner');
	await openHome(page, PHONE);
	await writeAndSave(page, 'Corinne and a very long afternoon');
	await atPhoneLooks(page, async () => {
		await expect(nameField(page)).toBeInViewport({ ratio: 1 });
		await expect(question(page).getByRole('button', { name: 'Cancel' })).toBeInViewport({
			ratio: 1
		});
	});
	await nameField(page).fill(`Nobodyatall${'x'.repeat(30)}`);
	await atPhoneLooks(page, async () => {
		await expect(addNew(page)).toBeInViewport({ ratio: 1 });
	});
});

test.describe('German', () => {
	const choose = async (page: Page, language: string, heading: RegExp) => {
		await page.goto('/settings');
		await page.getByRole('button', { name: language }).click();
		await expect(page.getByRole('heading', { name: heading })).toBeVisible();
	};

	test.afterEach(async ({ page, context }) => {
		await choose(page, 'English', /^Settings$/);
		await context.clearCookies({ name: LOCALE_COOKIE });
	});

	test('the question fits a phone', async ({ page }) => {
		await choose(page, 'Deutsch', /^Einstellungen$/);
		await page.setViewportSize(PHONE);
		await page.goto('/?compose');
		// The row of forms is drawn by script, so the page listens by now.
		await expect(page.getByTestId('quick-forms')).toBeVisible();
		await field(page).fill('Corinne und ein sehr langer Nachmittag');
		await save(page).click();
		await expect(question(page).getByRole('heading', { name: 'Um wen geht es?' })).toBeVisible();
		await atPhoneLooks(page, async () => {
			await expect(question(page).getByRole('button', { name: 'Abbrechen' })).toBeInViewport({
				ratio: 1
			});
		});
	});
});
