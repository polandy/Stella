import { expect, test } from './test';
import { identityRow, openPerson, signIn } from './app';
import { seedHousehold } from './seed';
import { expectFitsWidth, FITTED_SIZES } from './width';

// A save after Stella's session has ended keeps the form and is not reported as saved (docs/dev/02 §2.1).

test('a save after the session ended keeps the typed text, and goes through once signed in again', async ({
	page,
	context
}) => {
	await signIn(page);
	const person = 'Lotte Vandersmissen';
	await seedHousehold(page, [person]);
	await openPerson(page, new RegExp(person));
	const slot = await identityRow(page, page.locator('[data-fact="job"][data-slot]'));
	await slot.getByRole('button', { name: 'Add job' }).click();
	const editor = page.getByTestId('identity-facts').getByTestId('job-editor');
	await editor.getByLabel('Job title').fill('Glockengiesserin');
	const address = page.url();

	await context.clearCookies();
	await editor.getByRole('button', { name: 'Save' }).click();

	const notice = page.getByTestId('toast-notice');
	await expect(notice).toHaveText(/Not saved: you are signed out\. Sign in, then save again\./);
	await expect(notice).toHaveCount(1);
	await expect(editor.getByLabel('Job title')).toHaveValue('Glockengiesserin');
	expect(page.url()).toBe(address);
	for (const size of FITTED_SIZES) {
		await page.setViewportSize(size);
		await expectFitsWidth(page);
	}

	const opened = context.waitForEvent('page');
	await notice.getByRole('link', { name: 'Sign in' }).click();
	const tab = await opened;
	await tab.getByRole('button', { name: 'Sign in as demo user' }).click();
	await expect(tab.getByRole('heading', { name: 'What happened?' })).toBeVisible();
	await tab.close();

	await editor.getByRole('button', { name: 'Save' }).click();
	await expect(editor).toHaveCount(0);
	await expect(page.getByTestId('person-job')).toHaveText('Glockengiesserin');
});
