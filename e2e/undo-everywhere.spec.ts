import { expect, FIXED_NOW, test, type Page } from './test';
import { addPerson, addTag, appReady, openPerson, pickPerson, profileRow, signIn } from './app';
import { holdClock, runLetters, toast, undone } from './moment-toast';
import { expectFitsWidth, FITTED_SIZES, PHONE_SIZES, SCHEMES } from './width';
import { UNDO_WINDOW_MS } from '../src/lib/undo/pending-removals';
import { REPORT_REACHABILITY } from '../src/lib/pwa/reachability';

// Undo for a tag, a circle membership, an added idea, to-do and outing, and *Saved* (docs/dev/02 §2.23); `e2e/undo.spec.ts` covers a story item.

const PERSON = /Nicole Frei/;
// Each case owns its own tag, so neither can pass on what the other left behind.
const TAG_TAKEN_BACK = 'Zzz-undo-tag';
const TAG_LET_GO = 'Zzz-sent-tag';

/** A card with this title, e.g. a circle's Members. */
function section(page: Page, title: string) {
	return page.locator('section', { has: page.getByText(title, { exact: true }) }).first();
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('saving a tag says Saved and closes the form, and removing it takes the count with it', async ({
	page
}) => {
	await openPerson(page, PERSON);
	const tags = await profileRow(page, 'Tags');
	await expect(tags).toContainText('No tags yet.'); // the seed gives nobody a tag

	await tags.getByRole('button', { name: 'Add' }).click();
	await tags.getByPlaceholder('Tag name').fill(TAG_TAKEN_BACK);
	await tags.getByRole('button', { name: 'Add', exact: true }).last().click();

	// The save is reported where every save is reported, and the editor puts itself away.
	await expect(page.getByTestId('toast-notice')).toContainText('Saved');
	await expect(tags.getByPlaceholder('Tag name')).toHaveCount(0);
	await expect(tags).toContainText(TAG_TAKEN_BACK);
	await expect(tags).toContainText('1');

	// The section says it is empty rather than showing an empty list.
	await page.getByRole('button', { name: `Remove tag ${TAG_TAKEN_BACK}` }).click();
	await expect(tags).not.toContainText(TAG_TAKEN_BACK);
	await expect(tags).toContainText('0');
	await expect(tags).toContainText('No tags yet.');
	const toast = page.getByTestId('toast-undo');
	await expect(toast).toContainText('Tag removed');

	// Undo puts it back, and a reload proves nothing was ever sent.
	await toast.getByRole('button', { name: 'Undo' }).click();
	await expect(toast).toHaveCount(0);
	await expect(tags).toContainText(TAG_TAKEN_BACK);
	await page.reload();
	await expect(await profileRow(page, 'Tags')).toContainText(TAG_TAKEN_BACK);
});

test('a removal left alone is sent when the page is left, and the tag is gone for good', async ({
	page
}) => {
	await openPerson(page, PERSON);
	await addTag(page, TAG_LET_GO);

	await page.getByRole('button', { name: `Remove tag ${TAG_LET_GO}` }).click();
	await expect(page.getByTestId('toast-undo')).toBeVisible();

	// Leaving commits it: the next screen loads with the removal already sent.
	await openPerson(page, PERSON);
	await expect(page.getByTestId('toast-undo')).toHaveCount(0);
	await expect(await profileRow(page, 'Tags')).not.toContainText(TAG_LET_GO);
	await page.reload();
	await expect(await profileRow(page, 'Tags')).not.toContainText(TAG_LET_GO);
});

test('a member removed from a circle leaves the grid and comes back with Undo', async ({
	page
}) => {
	await page.goto('/circles');
	await page
		.getByTestId('circle-cards')
		.getByRole('link', { name: /Turnverein Länggasse/ })
		.click();
	const members = page.getByTestId('member-grid');
	const heading = section(page, 'Members');
	await expect(members.getByRole('link', { name: 'Beat Steiner' })).toBeVisible();
	await expect(heading).toContainText('4');

	// A member leaves through Select: no row carries a × of its own (docs/dev/05 §5.5).
	await page.getByRole('button', { name: 'Select', exact: true }).click();
	await page.getByLabel('Select Beat Steiner').check();
	await page.getByTestId('selection-bar').getByRole('button', { name: 'Remove' }).click();
	await page.getByRole('button', { name: 'Done selecting' }).click();
	await expect(members.getByRole('link', { name: 'Beat Steiner' })).toHaveCount(0);
	await expect(members.getByRole('link').first()).toBeVisible();
	await expect(heading).toContainText('3');
	const toast = page.getByTestId('toast-undo');
	await expect(toast).toContainText('Removed from the circle');

	// Taken back before the window closes: the grid, the count and the database are unchanged.
	await toast.getByRole('button', { name: 'Undo' }).click();
	await expect(members.getByRole('link', { name: 'Beat Steiner' })).toBeVisible();
	await expect(heading).toContainText('4');
	await page.reload();
	await expect(
		page.getByTestId('member-grid').getByRole('link', { name: 'Beat Steiner' })
	).toBeVisible();
});

/** A card's own add form, filled and saved; its buttons are found in either language. */
async function addOn(page: Page, card: 'gifts' | 'todos' | 'plans', title: string): Promise<void> {
	const section = page.locator(`#section-${card}`);
	const add = card === 'todos' ? /^(Add|Neu)$/ : /^(Idea|Idee)$/;
	await section.getByRole('button', { name: add }).click();
	const form = section.getByTestId(`${card.slice(0, -1)}-form`);
	await form.locator('[name="title"]').fill(title);
	await form.getByRole('button', { name: /^(Save|Speichern)$/ }).click();
	await expect(section.getByText(title)).toBeVisible();
}

test.describe('an added record is taken back from its toast', () => {
	test.beforeEach(async ({ page }) => {
		await page.clock.install({ time: new Date(FIXED_NOW) });
	});

	async function onNewPage(page: Page): Promise<string> {
		const first = `Zuruck${runLetters()}`;
		await addPerson(page, first, 'Probe');
		await holdClock(page);
		return first;
	}

	for (const { card, notice } of [
		{ card: 'gifts', notice: 'Idea noted for' },
		{ card: 'plans', notice: 'Outing saved for' }
	] as const) {
		test(`Undo after adding on the ${card} card removes it`, async ({ page }) => {
			const first = await onNewPage(page);
			const title = `Kite ${runLetters()}`;
			await addOn(page, card, title);
			await expect(toast(page)).toContainText(`${notice} ${first}`);

			await toast(page).getByRole('button', { name: 'Undo' }).click();
			await expect(undone(page)).toHaveText('Undone');
			await expect(page.locator(`#section-${card}`).getByText(title)).toHaveCount(0);
			await page.reload();
			await appReady(page);
			await expect(page.locator(`#section-${card}`).getByText(title)).toHaveCount(0);
		});
	}

	test('Undo after the write field’s to-do form removes it, and Open stands beside it', async ({
		page
	}) => {
		const first = await onNewPage(page);
		const personUrl = page.url();
		await page.goto('/');
		await appReady(page);
		await page.getByTestId('quick-forms').getByRole('button', { name: 'To-do' }).click();
		const form = page.getByTestId('quick-form');
		await pickPerson(form.getByRole('combobox', { name: 'About whom' }), `${first} Probe`);
		const title = `Ring ${runLetters()}`;
		await form.getByLabel('What is to do?').fill(title);
		await form.getByRole('button', { name: 'Save to-do' }).click();
		await expect(toast(page)).toContainText(`To-do saved for ${first}`);
		await expect(toast(page).getByRole('link', { name: 'Open' })).toBeVisible();

		await toast(page).getByRole('button', { name: 'Undo' }).click();
		await expect(undone(page)).toHaveText('Undone');
		await page.goto(personUrl);
		await appReady(page);
		await expect(page.locator('#section-todos')).toBeVisible();
		await expect(page.locator('#section-todos').getByText(title)).toHaveCount(0);
	});

	test('an idea the person gives is named for its recipient, and Undo removes it', async ({
		page
	}) => {
		const recipient = `Nehmer${runLetters()}`;
		await addPerson(page, recipient, 'Probe');
		await onNewPage(page);
		const card = page.locator('#section-gifts');
		await card.getByRole('button', { name: 'More for gifts' }).click();
		await page.getByRole('menuitem', { name: /gives…$/ }).click();
		const form = card.getByTestId('gift-gives-form');
		const title = `Drum ${runLetters()}`;
		await form.getByLabel('What?').fill(title);
		await pickPerson(form.getByRole('combobox'), `${recipient} Probe`);
		await form.getByRole('button', { name: 'Save' }).click();
		await expect(toast(page)).toContainText(`Idea noted for ${recipient}`);
		// What this person gives stands under its own tab.
		await card.getByRole('tab', { name: /^Gives/ }).click();
		await expect(card.getByText(title)).toBeVisible();

		await toast(page).getByRole('button', { name: 'Undo' }).click();
		await expect(undone(page)).toHaveText('Undone');
		await expect(card.getByText(title)).toHaveCount(0);
	});

	test('out of reach, Undo waits', async ({ page }) => {
		await onNewPage(page);
		await addOn(page, 'todos', `Write ${runLetters()}`);
		const button = toast(page).getByRole('button', { name: 'Undo' });
		await expect(button).toBeEnabled();

		await page.evaluate(
			({ type }) =>
				navigator.serviceWorker.dispatchEvent(
					new MessageEvent('message', { data: { type, reachable: false } })
				),
			{ type: REPORT_REACHABILITY }
		);
		await expect(button).toBeDisabled();
	});

	test('a to-do left alone stays once the window has passed', async ({ page }) => {
		const first = await onNewPage(page);
		const title = `Call ${runLetters()}`;
		await addOn(page, 'todos', title);
		await expect(toast(page)).toContainText(`To-do saved for ${first}`);

		await page.clock.runFor(UNDO_WINDOW_MS + 1);
		await expect(toast(page)).toHaveCount(0);
		await page.reload();
		await appReady(page);
		await expect(page.locator('#section-todos').getByText(title)).toBeVisible();
	});
});

test.describe('the toast after an added record fits', () => {
	test.afterEach(async ({ page }) => {
		await page.goto('/settings');
		await page.getByRole('button', { name: 'English' }).click();
		await expect(page.getByRole('heading', { name: /^Settings$/ })).toBeVisible();
	});

	async function fitsEverywhere(page: Page, text: string): Promise<void> {
		const before = page.viewportSize()!;
		for (const size of [...PHONE_SIZES, ...FITTED_SIZES]) {
			for (const scheme of SCHEMES) {
				await page.setViewportSize(size);
				await page.emulateMedia({ colorScheme: scheme });
				await expect(toast(page).filter({ hasText: text })).toBeInViewport({ ratio: 1 });
				await expectFitsWidth(page);
			}
		}
		await page.setViewportSize(before);
	}

	for (const { language, search, idea, todo, outing } of [
		{
			language: 'English',
			search: 'Search',
			idea: 'Idea noted for',
			todo: 'To-do saved for',
			outing: 'Outing saved for'
		},
		{
			language: 'Deutsch',
			search: 'Suche',
			idea: 'Idee für',
			todo: 'Todo für',
			outing: 'Unternehmung für'
		}
	]) {
		test(`on the person page and the gift list, ${language}`, async ({ page }) => {
			await page.clock.install({ time: new Date(FIXED_NOW) });
			const first = `Zuruck${runLetters()}`;
			await addPerson(page, first, 'Breitenmoser');
			const personPath = new URL(page.url()).pathname;
			await page.goto('/settings');
			await page.getByRole('button', { name: language }).click();
			await expect(page.locator('html')).toHaveAttribute(
				'lang',
				language === 'English' ? 'en' : 'de'
			);
			const ready = () =>
				expect(
					page.getByTestId('top-bar').getByRole('button', { name: search, includeHidden: true })
				).toBeEnabled();
			await page.goto(personPath);
			await ready();
			await holdClock(page);

			for (const [card, text] of [
				['gifts', idea],
				['todos', todo],
				['plans', outing]
			] as const) {
				await addOn(page, card, `A rather long title ${runLetters()}`);
				await fitsEverywhere(page, text);
				await page.clock.runFor(UNDO_WINDOW_MS + 1);
				await expect(toast(page)).toHaveCount(0);
			}

			await page.goto('/gifts?view=occasion');
			await ready();
			const row = page.getByTestId('gift-christmas-person').filter({ hasText: first });
			await row.getByRole('button').first().click();
			await row.locator('[name="title"]').fill(`Scarf ${runLetters()}`);
			await row.locator('form[action="?/addIdea"] button').click();
			await fitsEverywhere(page, idea);
		});
	}
});
