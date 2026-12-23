import { expect, test, type Page } from './test';
import { addPerson, appReady, factEditor, fillDate, signIn } from './app';
import { atPhoneLooks, expectFitsWidth } from './width';

// A death on the person page (docs/dev/02 §2.13.6); the suite's today is 15 June 2050.

const TABLET = { width: 1194, height: 834 };
const PHONES = [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 }
];

const fact = (page: Page, name: string) => page.locator(`[data-fact="${name}"]`);

/** A new person nobody else uses. */
async function addOwnPerson(page: Page): Promise<string> {
	const letters = Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
	await addPerson(page, `Rosa${letters}`, 'Abschied');
	return `Rosa${letters}`;
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('a death is recorded with its day under the dates, ends the age and the reminder, and is taken back', async ({
	page
}, testInfo) => {
	const first = await addOwnPerson(page);
	const url = page.url();
	const dates = await factEditor(page, 'dates');
	const addDate = dates.getByTestId('add-date');
	await addDate.getByLabel('Kind').selectOption({ label: 'Birthday' });
	await fillDate(addDate, 'Day', '1970-06-20');
	await addDate.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(dates.getByTestId('dates-list')).toContainText('20 June 1970');
	await page.goto('/');
	const comingUp = page.locator('main');
	await expect(comingUp.getByText(new RegExp(first)).first()).toBeVisible();

	await page.goto(url);
	await appReady(page);
	await expect(fact(page, 'birthday')).toContainText('79');
	await factEditor(page, 'dates');
	await dates.getByRole('button', { name: 'Died …' }).click();
	const form = dates.getByTestId('record-death');
	await fillDate(form, 'Day of death, if you know it', '2050-06-10');
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expect(form).toBeVisible();
		if (width === 412)
			await page
				.locator('[data-fact-editor="dates"]')
				.screenshot({ path: testInfo.outputPath(`died-form-${scheme}.png`) });
	});
	for (const viewport of [...PHONES, TABLET]) {
		await page.setViewportSize(viewport);
		await expectFitsWidth(page);
	}
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(dates.getByTestId('death')).toContainText('10 June 2050');
	await dates.getByRole('button', { name: 'Done' }).click();
	await expect(fact(page, 'died')).toContainText('10 June 2050');
	await expect(fact(page, 'birthday')).toContainText('20 June 1970');
	await expect(fact(page, 'birthday')).not.toContainText('79');
	for (const viewport of [...PHONES, TABLET]) {
		await page.setViewportSize(viewport);
		await expectFitsWidth(page);
	}
	await page
		.getByTestId('identity-facts')
		.screenshot({ path: testInfo.outputPath('died-fact.png') });

	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
	await expect(comingUp.getByText(new RegExp(first))).toHaveCount(0);

	await page.goto(url);
	await appReady(page);
	await factEditor(page, 'dates');
	await dates.getByRole('button', { name: 'Not deceased' }).click();
	await expect(dates.getByRole('button', { name: 'Died …' })).toBeVisible();
	await dates.getByRole('button', { name: 'Done' }).click();
	await expect(fact(page, 'died')).toHaveCount(0);
	await expect(fact(page, 'birthday')).toContainText('79');
});

test('a death may stand without a day, which is added later, and a day before the birthday is refused', async ({
	page
}) => {
	await addOwnPerson(page);
	const dates = await factEditor(page, 'dates');
	await dates.getByRole('button', { name: 'Died …' }).click();
	const form = dates.getByTestId('record-death');
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(dates.getByTestId('death')).toContainText('Day not known');

	const addDate = dates.getByTestId('add-date');
	if ((await addDate.count()) === 0)
		await dates.getByRole('button', { name: 'Add a date' }).click();
	await addDate.getByLabel('Kind').selectOption({ label: 'Birthday' });
	await fillDate(addDate, 'Day', '1950-03-04');
	await addDate.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(dates.getByTestId('dates-list')).toContainText('4 March 1950');

	await dates.getByRole('button', { name: 'Add the day' }).click();
	await fillDate(form, 'Day of death, if you know it', '1950-03-03');
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(form.getByRole('alert')).toHaveText('Please check the day');
	await fillDate(form, 'Day of death, if you know it', '2050-03-04');
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(dates.getByTestId('death')).toContainText('4 March 2050');
});
