import { expect, test } from '@playwright/test';
import { addPerson, appReady, signIn } from './app';

// The hero's refusals (docs/dev/02 §2.2): the description trimmed, an unknown gender refusing the whole edit; each case has its own person.

/** Six letters no other attempt shares, so a name made from them is this attempt's alone. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('saves a description without the spaces around it', async ({ page }) => {
	await addPerson(page, 'Ottilie', `Gfeller${runLetters()}`);

	await page.getByRole('button', { name: 'Add a description' }).click();
	await page.getByRole('textbox', { name: 'Edit description' }).fill('  Plays the alphorn  ');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByText('Plays the alphorn')).toBeVisible();

	await page.reload();
	await appReady(page);
	await page.getByRole('button', { name: 'Plays the alphorn' }).click();
	await expect(page.getByRole('textbox', { name: 'Edit description' })).toHaveValue(
		'Plays the alphorn'
	);
});

test('refuses a gender it does not know, and keeps the name as it was', async ({
	page,
	baseURL
}) => {
	const last = `Gfeller${runLetters()}`;
	await addPerson(page, 'Ottilie', last);
	const person = new URL(page.url()).pathname;

	// Against a hand-made form, asking for HTML as no-JS does; otherwise SvelteKit answers 200 JSON.
	const response = await page.request.post(`${person}?/editNameParts`, {
		form: {
			firstName: 'Renamed',
			lastName: last,
			nickname: '',
			displayName: '',
			formerName: '',
			gender: 'other'
		},
		headers: { origin: baseURL!, accept: 'text/html' }
	});
	expect(response.status()).toBe(400);

	// The positive control: the page still renders, under the name it had.
	await page.reload();
	await appReady(page);
	await expect(page.getByRole('heading', { name: `Ottilie ${last}` })).toBeVisible();
});
