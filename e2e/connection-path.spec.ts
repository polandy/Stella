import { expect, test } from '@playwright/test';
import { fromPeopleMenu, openPerson, pickPerson, signIn } from './app';

// "How are we connected?" from a person's card (docs/dev/02 §2.7, docs/dev/05 §5.5): the card asks who and the explorer traces it.

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('asks who from the card and arrives in the graph with the chain already traced', async ({
	page
}) => {
	await openPerson(page, /Lena Brunner/);
	const id = new URL(page.url()).pathname.split('/').pop()!;
	const card = page.locator('#section-relationships');

	await fromPeopleMenu(page, 'How are we connected?');
	await pickPerson(card.getByLabel('Lena Brunner and…'), 'Vreni Zbinden');
	await card.getByRole('link', { name: 'Trace it' }).click();

	// Both ends travel in the link, so the answer survives a reload or a shared URL.
	await expect(page).toHaveURL(new RegExp(`/graph\\?center=${id}&path=demo-c-`));
	await expect(page.locator('canvas').first()).toBeVisible();

	// The explorer answers with the people in between, not with a "no connection".
	const prompt = page.getByTestId('path-prompt');
	await expect(prompt).toContainText('Lena Brunner');
	await expect(prompt).toContainText('Vreni Zbinden');
	await expect(prompt).toContainText('→');
});

test('the question is not asked in the card that cannot answer it', async ({ page }) => {
	await openPerson(page, /Lena Brunner/);
	const card = page.locator('#section-relationships');

	// The card never draws a path itself: the picker hands the question on.
	await fromPeopleMenu(page, 'How are we connected?');
	await expect(card.getByRole('button', { name: 'Trace it' })).toBeDisabled();
	await expect(card.getByRole('button', { name: 'Connection path' })).toHaveCount(0);
});
