import { expect, FIXED_NOW, test, type Locator, type Page } from './test';
import { addPerson, appReady, fillDate, isoDaysAfter, serverToday, signIn } from './app';
import { UNDO_WINDOW_MS } from '../src/lib/undo/pending-removals';
import { dayLabel, type DateLanguage } from '../src/lib/dates/labels';
import { INTL_LOCALES } from '../src/lib/i18n/locales';
import { createTranslator } from '../src/lib/i18n/translate';
import { personIdOf, seedHousehold } from './seed';
import { atPhoneLooks, expectFitsWidth, FITTED_SIZES } from './width';

// An idea for later (docs/dev/02 §2.25.8, ADR-135); years come from the server's day, people are unique per run.

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

const english: DateLanguage = { t: createTranslator('en'), intlLocale: INTL_LOCALES.en };
const TABLET = { width: 744, height: 1133 };

const giftsCard = (page: Page) => page.locator('#section-gifts');

/** Opens the card's idea form with the title typed. */
async function startIdea(page: Page, title: string) {
	const card = giftsCard(page);
	await card.getByRole('button', { name: 'Idea', exact: true }).click();
	const form = card.getByTestId('gift-form');
	await form.getByLabel('What?').fill(title);
	return form;
}

/** At every width the page fits, and an age a year up and back leaves the picker where it was. */
async function expectSteady(page: Page, picker: Locator, shotPath: (name: string) => string) {
	for (const size of [...FITTED_SIZES, TABLET]) {
		await page.setViewportSize(size);
		await picker.scrollIntoViewIfNeeded();
		await expectFitsWidth(page);
		const before = await picker.boundingBox();
		await picker.getByRole('button', { name: 'One year older' }).click();
		await expect(picker.getByTestId('when-age')).toHaveText('6');
		await expectFitsWidth(page);
		expect(await picker.boundingBox()).toEqual(before);
		await picker.getByRole('button', { name: 'One year younger' }).click();
		await expect(picker.getByTestId('when-age')).toHaveText('5');
		await page.screenshot({ path: shotPath(String(size.width)) });
	}
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await picker.scrollIntoViewIfNeeded();
		await page.screenshot({ path: shotPath(`${width}-${scheme}`) });
	});
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('an idea for a day or for later waits under Later, out of the count, folded away on the household list', async ({
	page
}, testInfo) => {
	const next = Number((await serverToday(page)).slice(0, 4)) + 1;
	const letters = runLetters();
	await addPerson(page, 'Wendelin', `Wartmann${letters}`);
	const card = giftsCard(page);

	// No birth year: an age cannot be chosen, and the picker says how to give one.
	const form = await startIdea(page, `Sled ${letters}`);
	const picker = form.getByTestId('when-picker');
	await expect(picker.getByRole('radio', { name: 'From age' })).toBeDisabled();
	await expect(picker.getByRole('radio', { name: 'For a birthday' })).toBeDisabled();
	await expect(picker.getByRole('radio', { name: 'Christmas at age' })).toBeDisabled();
	await expect(picker.getByTestId('when-estimate')).toBeVisible();

	await picker.getByText('On a day', { exact: true }).click();
	await picker.getByRole('button', { name: `Christmas ${next}` }).click();
	await expect(picker.getByTestId('when-preview')).toContainText(`Due 24 December ${next}.`);
	await expect(picker.getByTestId('when-preview')).toContainText('It waits until');
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(form).toHaveCount(0);

	await expect(card.getByText('Nothing due yet. The ideas for later wait below.')).toBeVisible();
	await expect(card.getByRole('tab', { name: 'Ideas' })).toHaveText('Ideas');
	const fold = card.getByTestId('gift-later');
	await expect(fold).toHaveText('Later · 1');

	const later = await startIdea(page, `Kite ${letters}`);
	await later.getByTestId('when-picker').getByText('Later', { exact: true }).click();
	await expect(later.getByTestId('when-preview')).toHaveText(
		'Waits under Later. Once a year it asks whether it is still current.'
	);
	await later.getByRole('button', { name: 'Save' }).click();
	await expect(fold).toHaveText('Later · 2');

	await fold.click();
	const waiting = card.getByTestId('gift-waiting');
	// Soonest first, *later* last.
	await expect(waiting.getByTestId('when-chip')).toHaveText([`Christmas ${next}`, 'Later']);

	// Folded away on the household's shopping list too, until this member asks for them.
	await page.goto('/gifts');
	await appReady(page);
	await expect(page.getByText(`Sled ${letters}`)).toHaveCount(0);
	await expect(page.getByText(`Kite ${letters}`)).toHaveCount(0);
	const toggle = page.getByTestId('gift-list-waiting');
	await expect(toggle).toHaveText(/^\d+ ideas for later$/);
	await expect(toggle).toHaveAttribute('aria-pressed', 'false');
	await page.screenshot({ path: testInfo.outputPath('gifts-list-folded.png') });
	await toggle.click();
	await expect(toggle).toHaveAttribute('aria-pressed', 'true');
	const shown = page.locator('li[data-waiting]', { hasText: letters });
	await expect(shown.getByTestId('when-chip')).toHaveText([`Christmas ${next}`, 'Later']);
	await page.screenshot({ path: testInfo.outputPath('gifts-list-waiting.png') });

	// Remembered on this device: read again, the list still shows them.
	await page.reload();
	await appReady(page);
	await expect(toggle).toHaveAttribute('aria-pressed', 'true');
	await expect(shown).toHaveCount(2);
	await toggle.click();
	await expect(shown).toHaveCount(0);
});

test('an age counts from an estimated birth year, and taken back to now the idea is open again, in the brief too', async ({
	page
}) => {
	const year = Number((await serverToday(page)).slice(0, 4));
	const name = `Ottilie Altmann${runLetters()}`;
	await seedHousehold(page, [name], [], {}, [], [], [], { [name]: String(year - 34) });
	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);
	const card = giftsCard(page);

	const form = await startIdea(page, 'Telescope');
	const picker = form.getByTestId('when-picker');
	await picker.getByText('For a birthday', { exact: true }).click();
	await expect(picker.getByTestId('when-age')).toHaveText('35');
	for (let step = 0; step < 5; step++) {
		await picker.getByRole('button', { name: 'One year older' }).click();
	}
	await expect(picker.getByTestId('when-preview')).toContainText(`Turns 40 in about ${year + 6}.`);
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(form).toHaveCount(0);

	// Not one to bring yet: the brief leaves it out.
	await page.goto(`/contacts/${personIdOf(name)}/brief`);
	await appReady(page);
	await expect(page.getByText('Telescope')).toHaveCount(0);
	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);

	await card.getByTestId('gift-later').click();
	const row = card.getByTestId('gift-waiting').locator('li', { hasText: 'Telescope' });
	await expect(row.getByTestId('when-chip')).toHaveText('For the 40th birthday');

	await row.getByRole('button', { name: 'Edit “Telescope”' }).click();
	const edit = row.getByTestId('gift-form');
	await edit.getByTestId('when-picker').getByText('Now', { exact: true }).click();
	await edit.getByRole('button', { name: 'Save' }).click();
	await expect(card.getByTestId('gift-ideas').locator('li', { hasText: 'Telescope' })).toHaveCount(
		1
	);
	await expect(card.getByTestId('gift-later')).toHaveCount(0);
	await expect(card.getByRole('tab', { name: 'Ideas' })).toHaveText('Ideas · 1');

	await page.goto(`/contacts/${personIdOf(name)}/brief`);
	await appReady(page);
	await expect(page.getByTestId('brief-gifts')).toContainText('Telescope');
});

test('an idea for Christmas at an age names the Christmas Eve they are that age, a year on when born after it', async ({
	page
}) => {
	const year = Number((await serverToday(page)).slice(0, 4));
	const born = year - 5;
	const name = `Noel Winterberg${runLetters()}`;
	await seedHousehold(page, [name], [], {}, [], [], [], { [name]: `${born}-12-28` });
	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);
	const card = giftsCard(page);

	const form = await startIdea(page, 'Sledge');
	const picker = form.getByTestId('when-picker');
	await picker.getByText('Christmas at age', { exact: true }).click();
	await picker.getByRole('button', { name: 'One year older' }).click();
	const age = Number(await picker.getByTestId('when-age').textContent());
	// Born 28 December, they turn `age` after that year's Christmas Eve.
	await expect(picker.getByTestId('when-preview')).toContainText(
		`Christmas ${born + age + 1}, at age ${age}.`
	);
	await expect(picker.getByTestId('when-preview')).toContainText('It waits until');
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(form).toHaveCount(0);

	await expect(card.getByTestId('gift-later')).toHaveText('Later · 1');
	await card.getByTestId('gift-later').click();
	await expect(card.getByTestId('gift-waiting').getByTestId('when-chip')).toHaveText(
		`Christmas at ${age}`
	);
});

test('an age without a birth year links to estimating it', async ({ page }) => {
	await addPerson(page, 'Wendelin', `Schaetzer${runLetters()}`);
	const form = await startIdea(page, 'Bike');
	await form.getByTestId('when-estimate').click();
	await expect(page.locator('[data-fact-editor="dates"]')).toBeVisible();
});

test('a birthday entered among the dates opens the ages, for one person and for several', async ({
	page
}, testInfo) => {
	const name = `Florentine Dorn${runLetters()}`;
	await seedHousehold(page, [name]);
	// Turns 4 in 30 days, so the fifth birthday is far enough ahead to wait.
	const next = isoDaysAfter(await serverToday(page), 30);
	const born = `${Number(next.slice(0, 4)) - 4}${next.slice(4)}`;
	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);

	const card = page.getByTestId('identity-card');
	await card.getByTestId('identity-add-more').click();
	await card.locator('[data-fact="birthday"] button').click();
	await card.getByTestId('profile-birthday').getByRole('button', { name: 'Enter' }).click();
	const entry = card.getByTestId('birthday-form');
	await entry.getByLabel('Day', { exact: true }).fill(String(Number(born.slice(8))));
	await entry.getByLabel('Month', { exact: true }).fill(String(Number(born.slice(5, 7))));
	await entry.getByLabel('Year, if known').fill(born.slice(0, 4));
	await entry.getByRole('button', { name: 'Save' }).click();
	await expect(card.getByRole('button', { name: 'Remove Birthday' })).toBeVisible();
	await card.getByRole('button', { name: 'Done' }).click();

	const form = await startIdea(page, 'Bike');
	const picker = form.getByTestId('when-picker');
	await expect(picker.getByRole('radio', { name: 'From age' })).toBeEnabled();
	await expect(picker.getByRole('radio', { name: 'For a birthday' })).toBeEnabled();
	await expect(picker.getByRole('radio', { name: 'Christmas at age' })).toBeEnabled();
	await expect(picker.getByTestId('when-estimate')).toHaveCount(0);
	await picker.getByText('From age', { exact: true }).click();
	await expect(picker.getByTestId('when-age')).toHaveText('4');
	await picker.getByRole('button', { name: 'One year older' }).click();
	await expect(picker.getByTestId('when-preview')).toContainText('Turns 5 on');
	await expectSteady(page, picker, (name) => testInfo.outputPath(`person-${name}.png`));
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(form).toHaveCount(0);
	await expect(giftsCard(page).getByTestId('gift-later')).toHaveText('Later · 1');

	await page.goto(`/gifts/several?for=${personIdOf(name)}`);
	await appReady(page);
	const several = page.getByTestId('when-picker');
	await several.getByText('For a birthday', { exact: true }).click();
	for (const age of ['2', '3', '4', '5']) {
		await several.getByRole('button', { name: 'One year older' }).click();
		await expect(several.getByTestId('when-age')).toHaveText(age);
	}
	const row = page.getByTestId('group-row');
	await expect(row.getByTestId('group-row-line')).toContainText('Turns 5 on');
	await expect(row.getByTestId('group-row-age')).toHaveCount(0);
	await expect(row).toHaveAttribute('data-chosen', 'true');
	await expectSteady(page, several, (name) => testInfo.outputPath(`several-${name}.png`));
});

test.describe('a bought gift', () => {
	test.use({ shiftedDate: false });

	test('a bought gift keeps the day it is moved to, also once it is an idea again', async ({
		page
	}) => {
		// The page's clock is under the test's hand: only `runFor` ends an undo window.
		await page.clock.install({ time: new Date(FIXED_NOW) });
		const today = await serverToday(page);
		const first = isoDaysAfter(today, 20);
		const moved = isoDaysAfter(today, 45);
		const name = `Cosima Spaet${runLetters()}`;
		await seedHousehold(
			page,
			[name],
			[],
			{},
			[],
			[],
			[],
			{},
			{},
			{},
			{
				[name]: [{ title: 'Lantern', when: { kind: 'on_date', on: first } }]
			}
		);
		await page.goto(`/contacts/${personIdOf(name)}`);
		await appReady(page);
		const card = giftsCard(page);
		const row = card.locator('li', { hasText: 'Lantern' });
		const held = async (action: string, press: () => Promise<void>) => {
			await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
			await press();
			await expect(page.getByTestId('toast-undo')).toBeVisible();
			const sent = page.waitForResponse(
				(response) => response.request().method() === 'POST' && response.url().includes(action)
			);
			await page.clock.runFor(UNDO_WINDOW_MS + 1);
			await sent;
			await page.clock.resume();
		};
		await held('markGiftBought', async () => {
			await row.getByTestId('gift-buy-open').click();
			await row.getByTestId('gift-buy-save').click();
		});
		await expect(card.getByTestId('gift-ready')).toContainText('Lantern');

		await row.getByRole('button', { name: 'Edit “Lantern”' }).click();
		const edit = row.getByTestId('gift-form');
		await fillDate(edit.getByTestId('when-picker'), 'Day', moved);
		await edit.getByRole('button', { name: 'Save' }).click();
		await expect(edit).toHaveCount(0);

		await page.reload();
		await appReady(page);
		await row.getByRole('button', { name: 'Edit “Lantern”' }).click();
		const posted = edit.getByTestId('when-picker').locator('input[type="hidden"][name="whenOn"]');
		await expect(posted).toHaveValue(moved);
		await edit.getByRole('button', { name: 'Cancel' }).click();

		await held('markGiftBought', () => row.getByTestId('gift-not-bought').click());
		const idea = card.getByTestId('gift-ideas').locator('li', { hasText: 'Lantern' });
		await expect(idea.getByTestId('when-chip')).toContainText(dayLabel(english, moved));
	});
});
