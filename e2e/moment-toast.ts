import { expect, type Locator, type Page } from '@playwright/test';
import { addPerson } from './app';

// What the specs of a moment's toast share (docs/dev/02 §2.23).

export function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

export const toast = (page: Page) => page.getByTestId('toast-undo');
export const undone = (page: Page) => page.getByTestId('toast-notice');
export const story = (page: Page, text: string) =>
	page.locator('[data-story-item]', { hasText: text });
export const storyField = (page: Page) =>
	page.getByTestId('story-composer').getByRole('textbox').first();
export const editor = (page: Page) => page.getByTestId('journal-entry-editor');

export const holdClock = async (page: Page) =>
	page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);

/** A new person's page, with the clock held. */
export async function onNewPerson(page: Page): Promise<string> {
	const letters = runLetters();
	await addPerson(page, 'Undine', `Ruckholt${letters}`);
	await holdClock(page);
	return letters;
}

/** Writes a moment on the person's page. */
export async function saveInStory(page: Page, text: string): Promise<void> {
	await page
		.getByTestId('identity-actions')
		.getByRole('link', { name: /^(Write a moment|Moment festhalten)$/ })
		.click();
	await expect(storyField(page)).toBeFocused();
	await storyField(page).fill(text);
	await page
		.getByTestId('story-composer')
		.getByRole('button', { name: /^(Save|Speichern)/ })
		.click();
	await expect(story(page, text)).toHaveCount(1);
}

/** What SvelteKit waits at most, on a timer, between a click on a link and following it. */
const LINK_FOLLOWED_MS = 100;

/** Follows a link while the clock is held, which holds the router's own timer too. */
export async function follow(link: Locator): Promise<void> {
	await link.click();
	await link.page().clock.runFor(LINK_FOLLOWED_MS);
}
