import { expect, test, type Page } from './test';
import { appReady, signInAsNina } from './app';
import { expectFitsWidth } from './width';

// The household's form for a description (docs/dev/02 §2.28.17) against the scripted stand-in.

const OWN_FORM = 'One short sentence, nothing else.';
/** The default example's first sentence, which is all the stand-in answers. */
const TRIED = 'Giant fun for the whole family.';

const field = (page: Page) => page.getByLabel('Your form');
const line = (page: Page) => page.getByTestId('form-line');
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });
const reset = (page: Page) => page.getByRole('button', { name: 'Back to the default' });
const tryIt = (page: Page) => page.getByRole('button', { name: 'Try it', exact: true });

async function openForm(page: Page): Promise<void> {
	await page.goto('/settings');
	await appReady(page);
	await page.getByRole('link', { name: /^Form of the description/ }).click();
	await expect(page.getByRole('heading', { name: 'Form of the description' })).toBeVisible();
	await appReady(page);
}

test('a member reads the form and has no button', async ({ browser }) => {
	const nina = await signInAsNina(browser);
	await openForm(nina);
	await expect(field(nina)).toHaveValue(/Rewrite the description/);
	await expect(field(nina)).toHaveAttribute('readonly', '');
	await expect(nina.getByText('Only an admin changes the form.')).toBeVisible();
	await expect(save(nina)).toHaveCount(0);
	await expect(reset(nina)).toHaveCount(0);
	await expect(tryIt(nina)).toHaveCount(0);
	await nina.context().close();
});

test('an admin changes the form, tries it, saves it and goes back to the default', async ({
	page
}) => {
	await openForm(page);
	await expect(line(page)).toContainText('This is the default.');
	await expect(save(page)).toBeDisabled();
	await expect(reset(page)).toBeDisabled();
	const fallback = await field(page).inputValue();

	await field(page).fill(OWN_FORM);
	await expect(line(page)).toHaveText(`${OWN_FORM.length} of 1000 characters · Not saved yet.`);

	await tryIt(page).click();
	await expect(page.getByTestId('try-result')).toHaveText(TRIED);
	await expect(page.getByTestId('try-note')).toContainText(`${TRIED.length} of 600 characters`);
	// The try-out stored nothing and left the typed form alone.
	await expect(line(page)).toContainText('Not saved yet.');
	await expect(field(page)).toHaveValue(OWN_FORM);

	await save(page).click();
	await expect(line(page)).toContainText('The form is saved.');
	// Said to a screen reader too: the line itself holds the count, so it is no live region.
	await expect(page.getByRole('status').filter({ hasText: 'The form is saved.' })).toHaveCount(1);
	await page.reload();
	await appReady(page);
	await expect(field(page)).toHaveValue(OWN_FORM);
	await expect(save(page)).toBeDisabled();

	await reset(page).click();
	await expect(field(page)).toHaveValue(fallback);
	await save(page).click();
	await expect(line(page)).toContainText('This is the default.');
	await page.reload();
	await expect(field(page)).toHaveValue(fallback);
});

test('a refused try-out says why and keeps the result box', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 700 });
	await openForm(page);
	const box = page.getByTestId('try-result');
	const before = await box.boundingBox();

	await page.getByLabel('Example text').fill('A kite. [demo: nonsense]');
	await tryIt(page).click();
	await expect(page.getByTestId('try-note')).toHaveText(
		'The answer held a number that is not in the text.'
	);
	await expect(box).toHaveText('The result appears here.');
	expect(await box.boundingBox()).toEqual(before);
	await expectFitsWidth(page);

	// A request that never arrives is said in the same place.
	await page.route('**/settings/description-form?/try', (route) => route.abort());
	await tryIt(page).click();
	await expect(page.getByTestId('try-note')).toHaveText('The try-out didn’t work. Try again.');

	await page.getByLabel('Example text').fill('  ');
	await expect(tryIt(page)).toBeDisabled();
	await page.getByLabel('Example text').fill('A kite.');
	await expect(tryIt(page)).toBeEnabled();
	await field(page).fill('');
	await expect(tryIt(page)).toBeDisabled();
	await expect(line(page)).toContainText('The form is empty.');
});
