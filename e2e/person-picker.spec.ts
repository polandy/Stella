import { expect, test } from '@playwright/test';
import { openPerson, pickPerson, signIn } from './app';

// The picker's accessible name (docs/dev/05 §5.7, §5.9): a `<label>` names its first labelable descendant, a chip's remove button once picked, so callers use `for`.

test('keeps its name once a chip is in it, where a wrapping label would have lost it', async ({
	page
}) => {
	await signIn(page);
	// `openPerson` waits for the shell; *Log contact* does nothing before it.
	await openPerson(page, /Lena Brunner/);
	await page.getByRole('button', { name: 'Log contact' }).first().click();

	const form = page.locator('form[action="?/logInteraction"]');
	await expect(form).toBeVisible();
	const field = form.getByLabel('Who else was there?');

	// The positive control: with no chip the label already works.
	await expect(field).toHaveCount(1);

	await pickPerson(field, 'Noah Brunner');
	await expect(form.getByText('Noah Brunner')).toBeVisible();

	// Still exactly one control answers to the name, the one you type into.
	await expect(field).toHaveCount(1);
	await field.fill('Mia');
	await expect(field).toHaveValue('Mia');
});
