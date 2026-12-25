import { expect, test, type Locator, type Page } from './test';
import {
	addPerson,
	appReady,
	factEditor,
	fillDate,
	openEverythingAhead,
	pickPerson,
	signIn
} from './app';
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
	await openEverythingAhead(page);
	const comingUp = page.getByTestId('coming-up');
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
	await openEverythingAhead(page);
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

const randomLetters = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');

/** Links the open person to `other` and waits for the saved row. */
async function linkTo(
	page: Page,
	fields: { type: string; person: string; status?: string }
): Promise<void> {
	await page.getByRole('button', { name: 'Add relationship' }).click();
	const form = page.locator('form[action="?/addRelationship"]');
	await form.locator('select[name=typeChoice]').selectOption({ label: fields.type });
	await pickPerson(form.getByLabel('Person'), fields.person);
	if (fields.status) await form.locator('select[name=status]').selectOption(fields.status);
	await form.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(
		page.getByTestId('relationship-list').locator('li').filter({ hasText: fields.person })
	).toBeVisible();
}

async function openDiedFromMenu(page: Page) {
	await page.getByRole('button', { name: 'More actions' }).click();
	const items = page.getByRole('menuitem');
	const names = await items.allInnerTexts();
	const at = names.findIndex((name) => name.includes('Died …'));
	expect(names[at + 1]).toMatch(/^Archive/);
	await items.nth(at).click();
	return page.locator('[data-fact-editor="dates"]');
}

test('the person menu opens the death form, then the recorded line, under one constant label', async ({
	page
}, testInfo) => {
	await addOwnPerson(page);
	let dates = await openDiedFromMenu(page);
	const form = dates.getByTestId('record-death');
	await expect(form).toBeVisible();
	await expect(dates.getByTestId('death-widowed-hint')).toHaveCount(0);
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expect(form).toBeVisible();
		if (width === 412)
			await page
				.locator('[data-fact-editor="dates"]')
				.screenshot({ path: testInfo.outputPath(`menu-died-form-${scheme}.png`) });
	});
	for (const viewport of [...PHONES, TABLET]) {
		await page.setViewportSize(viewport);
		await expectFitsWidth(page);
	}
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(dates.getByTestId('death')).toBeVisible();
	// With no other date the add form stands open, and its Cancel closes the editor.
	await dates.getByTestId('add-date').getByRole('button', { name: 'Cancel' }).click();
	await expect(dates).toHaveCount(0);

	// Same label with a death on record; the editor shows the recorded line, not the form.
	dates = await openDiedFromMenu(page);
	await expect(dates.getByTestId('death')).toContainText('Day not known');
	await expect(dates.getByTestId('record-death')).toHaveCount(0);
	await expect(dates.getByRole('button', { name: 'Add the day' })).toBeFocused();
});

test('the death form says the marriage or partnership ends, only for one that holds', async ({
	page
}) => {
	await signIn(page);
	const tag = randomLetters();
	const others = {
		former: `Vera${tag} Keller`,
		partner: `Eva${tag} Moser`,
		spouse: `Anna${tag} Brunner`
	};
	for (const name of Object.values(others)) {
		const [first, last] = name.split(' ');
		await addPerson(page, first, last);
	}
	const hint = (dates: Locator) => dates.getByTestId('death-widowed-hint');

	await addPerson(page, `Karl${tag}`, 'Former');
	await linkTo(page, { type: 'Partner of', person: others.former, status: 'former' });
	let dates = await openDiedFromMenu(page);
	await expect(dates.getByTestId('record-death')).toBeVisible();
	await expect(hint(dates)).toHaveCount(0);

	await addPerson(page, `Karl${tag}`, 'Partner');
	await linkTo(page, { type: 'Partner of', person: others.partner, status: 'current' });
	dates = await openDiedFromMenu(page);
	await expect(hint(dates)).toHaveText(
		`The partnership with ${others.partner} ends with the death and reads as widowed.`
	);

	await addPerson(page, `Karl${tag}`, 'Spouse');
	await linkTo(page, { type: 'Spouse of', person: others.spouse, status: 'current' });
	dates = await openDiedFromMenu(page);
	await expect(hint(dates)).toHaveText(
		`The marriage to ${others.spouse} ends with the death and reads as widowed.`
	);
	// Once the death is recorded the line is gone, though the tie is still current.
	await dates.getByTestId('record-death').getByRole('button', { name: 'Save' }).click();
	await expect(dates.getByTestId('death')).toBeVisible();
	await dates.getByRole('button', { name: 'Add the day' }).click();
	await expect(dates.getByTestId('record-death')).toBeVisible();
	await expect(hint(dates)).toHaveCount(0);
});

test('Died … takes the cursor to the form, also with the editor open, and does not reopen from a fact', async ({
	page
}) => {
	await addOwnPerson(page);
	const dates = await factEditor(page, 'dates');
	const addDate = dates.getByTestId('add-date');
	await addDate.getByLabel('Kind').selectOption({ label: 'Birthday' });
	await fillDate(addDate, 'Day', '1970-06-20');
	await addDate.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(dates.getByTestId('dates-list')).toContainText('20 June 1970');

	// The editor is already open: Died … still moves the cursor into the death form.
	await openDiedFromMenu(page);
	const form = page.getByTestId('record-death');
	await expect(form).toBeVisible();
	await expect(form.locator(':focus')).toHaveCount(1);

	// Dismissed, the next opening from the fact shows no death form; the menu opens it again.
	await form.getByRole('button', { name: 'Cancel' }).click();
	// A save reloads the page data; it must not ask for the death form again.
	if ((await dates.getByTestId('add-date').count()) === 0)
		await dates.getByRole('button', { name: 'Add a date' }).click();
	await addDate.getByLabel('Kind').selectOption({ label: 'Anniversary' });
	await fillDate(addDate, 'Day', '2001-05-05');
	await addDate.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(dates.getByTestId('dates-list')).toContainText('5 May 2001');
	await expect(page.getByTestId('record-death')).toHaveCount(0);
	await page.getByRole('button', { name: 'Done' }).click();
	await expect(page.locator('[data-fact-editor="dates"]')).toHaveCount(0);
	await page.locator('[data-edit="dates"]').first().click();
	await expect(page.locator('[data-fact-editor="dates"]')).toBeVisible();
	await expect(page.getByTestId('record-death')).toHaveCount(0);
	await page.getByRole('button', { name: 'Done' }).click();
	await expect(page.locator('[data-fact-editor="dates"]')).toHaveCount(0);
	await openDiedFromMenu(page);
	await expect(page.getByTestId('record-death')).toBeVisible();
	await expect(page.getByTestId('record-death').locator(':focus')).toHaveCount(1);
});

test('taking a death back is refused while the survivor has a new partner', async ({
	page
}, testInfo) => {
	const tag = randomLetters();
	const [anna, jonas, karl] = [`Anna${tag} Brunner`, `Jonas${tag} Keller`, `Karl${tag} Brunner`];
	await addPerson(page, `Jonas${tag}`, 'Keller');
	await addPerson(page, `Karl${tag}`, 'Brunner');
	const karlUrl = page.url();
	await addPerson(page, `Anna${tag}`, 'Brunner');
	const annaUrl = page.url();
	await linkTo(page, { type: 'Spouse of', person: karl });

	await page.goto(karlUrl);
	await appReady(page);
	const dates = await openDiedFromMenu(page);
	await dates.getByTestId('record-death').getByRole('button', { name: 'Save' }).click();
	await expect(dates.getByTestId('death')).toBeVisible();

	await page.goto(annaUrl);
	await appReady(page);
	await linkTo(page, { type: 'Partner of', person: jonas });

	await page.goto(karlUrl);
	await appReady(page);
	await factEditor(page, 'dates');
	await dates.getByRole('button', { name: 'Not deceased' }).click();
	const refusal = dates.getByRole('alert');
	await expect(refusal).toHaveText(
		`${anna} is with ${jonas} by now, and that partnership still holds. Set one of the two to former first.`
	);
	// The recorded line stays: nothing was taken back, and no day form opened.
	await expect(dates.getByTestId('death')).toBeVisible();
	await expect(dates.getByTestId('record-death')).toHaveCount(0);
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expect(refusal).toBeVisible();
		if (width === 412)
			await page
				.locator('[data-fact-editor="dates"]')
				.screenshot({ path: testInfo.outputPath(`take-back-refused-${scheme}.png`) });
	});
	for (const viewport of [...PHONES, TABLET]) {
		await page.setViewportSize(viewport);
		await expectFitsWidth(page);
	}
});
