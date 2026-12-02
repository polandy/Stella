import { expect, test, type Page } from '@playwright/test';
import { appReady, openPerson, signIn } from './app';

// Naming a person in a note (docs/dev/02 §2.5, §2.20.1); the note lives on Heidi Lehmann and Kurt Lehmann is renamed, both unread by other cases.

// The first case's note is what the rest read, so an early failure stops the file.
test.describe.configure({ mode: 'serial' });

const SUBJECT = /Heidi Lehmann/;
const MENTIONED = 'Kurt Lehmann';
// The surname, as demo ids are built from first names and "Kurt" would pass against a raw-body index too.
const MENTIONED_SURNAME = 'Lehmann';
const RENAMED = 'Kurt Bosshard';
const MARKER = 'Briefkasten';
const BODY = `${MARKER} repariert mit `;

/** Opens the Notes tab of the person whose page is showing. */
async function openNotes(page: Page): Promise<void> {
	await expect(page.locator('#section-notes')).toBeVisible();
}

/** The chip a mention renders as, inside the note's body rather than anywhere else. */
function chip(page: Page) {
	return page.locator('.note-body a.mention');
}

/** Writes the note, picking the mentioned person from the @-list rather than typing them. */
async function writeTheNote(page: Page): Promise<void> {
	await openNotes(page);
	await page.getByRole('button', { name: 'Add note' }).click();
	const field = page.getByRole('textbox', { name: 'Note' });
	await field.fill(BODY);
	await field.pressSequentially('@Kurt');
	await page.getByTestId('mention-picker').getByRole('option', { name: MENTIONED }).click();
	// The picker inserts the handle without a space, which is the form the resolver reads.
	await expect(field).toHaveValue(`${BODY}@KurtLehmann `);
	await page.getByRole('button', { name: 'Add note' }).click();
	await expect(page.getByTestId('toast-notice')).toContainText('Saved');
}

/** Renames the person whose page is showing, through the heading's own inline editor. */
async function rename(page: Page, from: string, to: string): Promise<void> {
	await page.getByRole('button', { name: from }).click();
	await page.getByRole('textbox', { name: 'Shown as' }).fill(to);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('heading', { name: to })).toBeVisible();
}

// Counted by filter, as the seeded notes name the neighbours too.
function hitForOurNote(page: Page) {
	return page.getByRole('link').filter({ hasText: MARKER });
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('turns a name picked from the @-list into a link to that person', async ({ page }) => {
	await openPerson(page, SUBJECT);
	await writeTheNote(page);

	// Saving lands back on the story, so the note is read where it lives.
	await openNotes(page);
	await expect(page.getByText(MARKER)).toBeVisible();
	await expect(chip(page)).toHaveText(`@${MENTIONED}`);

	await chip(page).click();
	await expect(page.getByRole('heading', { name: MENTIONED })).toBeVisible();
});

test('finds the note by the name it mentions, which its stored text does not contain', async ({
	page
}) => {
	await page.goto(`/search?q=${MENTIONED_SURNAME}`);
	await expect(hitForOurNote(page)).toHaveCount(1);
});

test('does not index the mention token as the word “contact”', async ({ page }) => {
	await page.goto('/search?q=contact');
	await expect(hitForOurNote(page)).toHaveCount(0);

	// The positive control: the rest of the body is indexed, so the empty result is the token stripped.
	await page.goto(`/search?q=${encodeURIComponent(MARKER)}`);
	await expect(hitForOurNote(page)).toHaveCount(1);
});

test('follows a rename of the mentioned person, in the chip and in the search', async ({
	page
}) => {
	await openPerson(page, new RegExp(MENTIONED));
	await rename(page, MENTIONED, RENAMED);

	await openPerson(page, SUBJECT);
	await openNotes(page);
	await expect(chip(page)).toHaveText(`@${RENAMED}`);

	await page.goto('/search?q=Bosshard');
	await expect(hitForOurNote(page)).toHaveCount(1);
	// The old name goes with it: only the id was ever stored.
	await page.goto(`/search?q=${encodeURIComponent(MENTIONED)}`);
	await expect(hitForOurNote(page)).toHaveCount(0);

	// Put him back, so the rest of the suite meets the household the seed left behind.
	await openPerson(page, new RegExp(RENAMED));
	await rename(page, RENAMED, MENTIONED);
	await openPerson(page, SUBJECT);
	await openNotes(page);
	await expect(chip(page)).toHaveText(`@${MENTIONED}`);
});

test('offers the same picker in the journal composer, which had none', async ({ page }) => {
	await openPerson(page, SUBJECT);
	await page.getByRole('link', { name: 'Open journal' }).click();
	await appReady(page);
	// The composer sits behind a button, so the journal opens as a list rather than a form.
	await page.getByRole('button', { name: 'Write a moment' }).click();

	const field = page.getByRole('textbox', { name: 'Moment', exact: true });
	await field.pressSequentially('@Kurt');
	await expect(
		page.getByTestId('mention-picker').getByRole('option', { name: MENTIONED })
	).toBeVisible();

	// Nothing is written: the picker is dismissed and the entry never saved.
	await page.keyboard.press('Escape');
	await expect(page.getByTestId('mention-picker')).toHaveCount(0);
});
