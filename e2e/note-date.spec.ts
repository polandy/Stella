import { expect, test, type Page } from '@playwright/test';
import { addPerson, signIn } from './app';

// When a note was written (docs/dev/02 §2.5, docs/dev/05 §5.5): a relative word, the exact day in a bubble on tap.

function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

const notesCard = (page: Page) => page.locator('#section-notes');
const note = (page: Page, text: string) => notesCard(page).locator('li', { hasText: text });

async function writeNote(page: Page, text: string) {
	await notesCard(page).getByRole('button', { name: 'Add note' }).click();
	await page.getByRole('textbox', { name: 'Note' }).fill(text);
	await notesCard(page).getByRole('button', { name: 'Add note' }).click();
	await expect(note(page, text)).toHaveCount(1);
}

/** The exact day `dayLabel` would write for today, in the demo's English locale. */
function exactDay(): string {
	return new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** A pattern matching exactly one of these literal strings (escaped: nothing here is a regex). */
const anyOf = (texts: string[]) =>
	new RegExp(
		`^\\s*(${texts.map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\s*$`
	);

test('a note names when it was written, and the exact day on tap', async ({ page }) => {
	const text = `notiz${runLetters()}`;

	await signIn(page);
	await addPerson(page, 'Edwina', `Prell${runLetters()}`);
	const before = exactDay();
	await writeNote(page, text);
	// A run past midnight has two honest answers; otherwise both are today (docs/dev/08 §8.4.2).
	const days = [...new Set([before, exactDay()])];
	const words = days.length === 1 ? ['today'] : ['today', 'yesterday'];

	const dateBtn = note(page, text).getByRole('button', {
		name: anyOf(days.map((day) => `Created ${day}`))
	});
	await expect(dateBtn).toHaveText(anyOf(words));
	await expect(dateBtn).toHaveAttribute('aria-expanded', 'false');

	// Tapping it opens the exact day as a dismissable bubble, not a navigation.
	await dateBtn.click();
	await expect(dateBtn).toHaveAttribute('aria-expanded', 'true');
	const bubble = note(page, text).getByRole('status');
	await expect(bubble).toHaveText(anyOf(days));

	// Escape closes it and returns focus to the date.
	await page.keyboard.press('Escape');
	await expect(bubble).toHaveCount(0);
	await expect(dateBtn).toBeFocused();

	// A tap on the note's body, clear of the date button's near-miss tolerance, closes it without following a link.
	await dateBtn.click();
	await expect(bubble).toBeVisible();
	await note(page, text).locator('.note-body').click();
	await expect(bubble).toHaveCount(0);
});
