import { expect, test, type Locator, type Page } from '@playwright/test';
import { addPerson, addTag, openPeople, openPerson, profileRow, recordAction, signIn } from './app';

// A tag lives as long as someone carries it (docs/dev/02 §2.8); every absent chip is read against a `KEEPER_TAG` asserted first (docs/dev/08 §8.4), and the tag names are prefixed so they never collide with `undo-everywhere.spec.ts`'s.

/** The household's tag chip row above the people list. */
const chipRow = (page: Page): Locator => page.getByTestId('tag-chips');

/** One tag's filter chip inside that row. */
const chip = (page: Page, name: string): Locator =>
	chipRow(page).getByRole('link', { name, exact: true });

/** Deferred behind the undo toast (docs/dev/02 §2.23); `openPeople` commits it, never waiting out the window. */
async function removeTag(page: Page, name: string): Promise<void> {
	const tags = await profileRow(page, 'Tags');
	await page.getByRole('button', { name: `Remove tag ${name}` }).click();
	await expect(tags).not.toContainText(name);
	await expect(page.getByTestId('toast-undo')).toBeVisible();
}

/** A fresh render's Tags row, proving a deferred removal actually landed. */
async function reloadedTags(page: Page, who: string): Promise<Locator> {
	await openPerson(page, new RegExp(who));
	await page.reload();
	return profileRow(page, 'Tags');
}

/** Deletes the open person for good, through the two steps the page asks for. */
async function deleteForGood(page: Page, who: string): Promise<void> {
	await recordAction(page, 'Delete for good');
	await page.getByRole('button', { name: `Delete ${who}` }).click();
	await expect(page.getByRole('heading', { name: 'People' })).toBeVisible();
}

const LONE_CARRIER = 'Tamsin Okonkwo';
const LONE_TAG = 'Zzz-lone-badge';
const LONE_KEEPER_TAG = 'Zzz-lone-keeper';
const SHARED_TAG = 'Zzz-shared-crew';
const KEEPER_TAG = 'Zzz-keeper-crew';
const FIRST_OF_TWO = 'Rufus Okonkwo';
const LAST_OF_TWO = 'Marisol Okonkwo';

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('the chip goes with the last person carrying it when they are deleted', async ({ page }) => {
	await addPerson(page, 'Tamsin', 'Okonkwo');
	await addTag(page, LONE_TAG);
	// His chip is untouched, the control the assertions read against; a row with no chips is not rendered at all.
	await addPerson(page, 'Bram', 'Okonkwo');
	await addTag(page, LONE_KEEPER_TAG);

	// The positive control: while she carries it, the tag is in the row.
	await openPeople(page);
	await expect(chip(page, LONE_KEEPER_TAG)).toBeVisible();
	await expect(chip(page, LONE_TAG)).toBeVisible();

	await openPerson(page, new RegExp(LONE_CARRIER));
	await deleteForGood(page, LONE_CARRIER);

	// Her assignments went by cascade, so the tag is swept up after the delete.
	await expect(chip(page, LONE_KEEPER_TAG)).toBeVisible();
	await expect(chip(page, LONE_TAG)).toHaveCount(0);
	await page.reload();
	await expect(chip(page, LONE_KEEPER_TAG)).toBeVisible();
	await expect(chip(page, LONE_TAG)).toHaveCount(0);
});

test('a tag still on someone else survives, and goes only with the last carrier', async ({
	page
}) => {
	await addPerson(page, 'Rufus', 'Okonkwo');
	await addTag(page, SHARED_TAG);
	await addPerson(page, 'Marisol', 'Okonkwo');
	await addTag(page, SHARED_TAG); // the same name is the same tag, not a second one
	// Nobody takes this off; a row showing it was rendered from a load, not caught mid-navigation.
	await addTag(page, KEEPER_TAG);

	await openPeople(page);
	await expect(chip(page, KEEPER_TAG)).toBeVisible();
	await expect(chip(page, SHARED_TAG)).toBeVisible();

	// His reloaded page proves the removal was sent, so a chip still showing means something.
	await openPerson(page, new RegExp(FIRST_OF_TWO));
	await removeTag(page, SHARED_TAG);
	const rufusTags = await reloadedTags(page, FIRST_OF_TWO);
	await expect(rufusTags).toContainText('No tags yet.');
	await expect(rufusTags).not.toContainText(SHARED_TAG);

	// Still carried by her, so the chip stays; delete-when-empty must not fire on every removal.
	await openPeople(page);
	await expect(chip(page, KEEPER_TAG)).toBeVisible();
	await expect(chip(page, SHARED_TAG)).toBeVisible();

	// Taken off the last one: nobody carries it, so the tag itself goes.
	await openPerson(page, new RegExp(LAST_OF_TWO));
	await removeTag(page, SHARED_TAG);
	const marisolTags = await reloadedTags(page, LAST_OF_TWO);
	await expect(marisolTags).toContainText(KEEPER_TAG);
	await expect(marisolTags).not.toContainText(SHARED_TAG);

	await openPeople(page);
	await expect(chip(page, KEEPER_TAG)).toBeVisible();
	await expect(chip(page, SHARED_TAG)).toHaveCount(0);
	await page.reload();
	await expect(chip(page, KEEPER_TAG)).toBeVisible();
	await expect(chip(page, SHARED_TAG)).toHaveCount(0);
});
