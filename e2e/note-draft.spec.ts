import { expect, test, type Page } from './test';
import { addPerson, appReady, signIn } from './app';

// An unsaved note stays with the person it was written about (docs/dev/02 §2.5).

function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

const notesCard = (page: Page) => page.locator('#section-notes');
const noteField = (page: Page) => page.getByRole('textbox', { name: 'Note' });
const addNote = (page: Page) => notesCard(page).getByRole('button', { name: 'Add note' });

test('an unsaved note never appears on, or saves to, another person’s page', async ({ page }) => {
	const letters = runLetters();
	const first = `Berta${letters}`;
	const other = `${first} Draft${letters}`;
	const draft = `entwurf${letters}`;
	const written = `notiz${letters}`;

	await signIn(page);
	await addPerson(page, first, `Draft${letters}`);
	await addPerson(page, 'Edwina', `Draft${letters}`);
	const firstUrl = page.url();

	// A saved note naming Berta gives the client-side link from one person's page to the other's.
	await addNote(page).click();
	await noteField(page).fill('Kennt ');
	await noteField(page).pressSequentially(`@${first}`);
	await page.getByTestId('mention-picker').getByRole('option', { name: other }).click();
	await addNote(page).click();
	const toOther = notesCard(page).getByRole('link', { name: new RegExp(`Draft${letters}`) });
	await expect(toOther).toBeVisible();
	await expect(noteField(page)).toHaveCount(0);

	await addNote(page).click();
	await noteField(page).fill(draft);
	await page.getByRole('checkbox', { name: 'Pin', exact: true }).check();
	await notesCard(page).getByRole('radio', { name: 'Private' }).check();
	// Gone after a full page load, so it shows the app navigated on its own.
	await page.evaluate(() => ((window as { sameDocument?: boolean }).sameDocument = true));
	await toOther.click();
	await expect(page.getByRole('heading', { name: other })).toBeVisible();
	expect(await page.evaluate(() => (window as { sameDocument?: boolean }).sameDocument)).toBe(true);
	await appReady(page);

	await expect(noteField(page)).toHaveCount(0);
	await addNote(page).click();
	await expect(noteField(page)).toHaveValue('');
	await expect(page.getByRole('checkbox', { name: 'Pin', exact: true })).not.toBeChecked();
	await expect(notesCard(page).getByRole('radio', { name: 'Shared' })).toBeChecked();
	await noteField(page).fill(written);
	await addNote(page).click();
	await expect(notesCard(page).locator('li', { hasText: written })).toHaveCount(1);
	await expect(notesCard(page)).not.toContainText(draft);

	// Back again: what was written on Berta's page stayed there, and the draft was dropped.
	await page.goBack();
	await expect(page).toHaveURL(firstUrl);
	await expect(toOther).toBeVisible();
	await expect(noteField(page)).toHaveCount(0);
	await expect(notesCard(page)).not.toContainText(written);
	await expect(notesCard(page)).not.toContainText(draft);
});
