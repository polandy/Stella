import { expect, FIXED_NOW, test, type Page } from './test';
import { appReady, signIn } from './app';
import { personIdOf, seedHousehold } from './seed';
import { expectFitsWidth } from './width';
import { UNDO_WINDOW_MS } from '../src/lib/undo/pending-removals';

test.use({ shiftedDate: false });

// The birthday's fixed line among the dates, edited in place (docs/dev/02 §2.13.2, docs/dev/design/screens/person.md).

const SIZES = [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 744, height: 1133 },
	{ width: 1194, height: 834 }
] as const;

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

async function openDates(page: Page, name: string) {
	await page.goto(`/contacts/${personIdOf(name)}?edit=dates`);
	await appReady(page);
	return page.locator('[data-fact-editor="dates"]');
}

async function fillDay(page: Page, day: string, month: string, year: string, age = '') {
	const form = page.getByTestId('birthday-form');
	await form.getByLabel('Day', { exact: true }).fill(day);
	await form.getByLabel('Month', { exact: true }).fill(month);
	await form.getByLabel('Year, if known').fill(year);
	await form.getByLabel('or age').fill(age);
}

test('a birthday is entered, changed, hidden from Home, removed and put back in place', async ({
	page
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const name = `Lena Brunner${runLetters()}`;
	await seedHousehold(page, [name]);

	const editor = await openDates(page, name);
	const line = editor.getByTestId('profile-birthday');
	const value = line.getByTestId('birthday-value');

	// A line is there before there is a birthday.
	await expect(value).toContainText('not entered');
	await expect(line.getByRole('checkbox')).toHaveCount(0);

	await line.getByRole('button', { name: 'Enter' }).click();
	// A day that is none is named, and nothing can be saved.
	const save = page.getByTestId('birthday-form').getByRole('button', { name: 'Save' });
	await fillDay(page, '31', '2', '');
	await expect(page.getByTestId('birthday-form').getByRole('alert')).toHaveText(
		'There is no such day in the calendar.'
	);
	await expect(save).toBeDisabled();
	await fillDay(page, '14', '3', '1990');
	await expect(page.getByTestId('birthday-form').getByRole('alert')).toHaveCount(0);
	await save.click();
	await expect(value).toContainText('14 March 1990');
	await expect(value).toContainText('60 years');

	// Changed in place.
	await line.getByRole('button', { name: 'Change birthday' }).click();
	await fillDay(page, '15', '3', '1990');
	await page.getByTestId('birthday-form').getByRole('button', { name: 'Save' }).click();
	await expect(value).toContainText('15 March 1990');

	// Hidden from Home and shown again, and it survives a reload.
	const show = line.getByLabel('Show birthday on Home');
	await expect(show).toBeChecked();
	await show.uncheck();
	await expect(show).not.toBeChecked();
	await openDates(page, name);
	await expect(show).not.toBeChecked();
	await show.check();
	await expect(show).toBeChecked();

	// Removed, taken back with Undo, then removed for good once the window has passed.
	await line.getByRole('button', { name: 'Remove Birthday' }).click();
	await expect(value).toContainText('not entered');
	// Nothing can be entered, changed or switched under a removal that is still to come.
	await expect(line.getByRole('button', { name: 'Enter' })).toHaveCount(0);
	await expect(line.getByRole('button', { name: 'Change birthday' })).toHaveCount(0);
	await expect(line.getByRole('checkbox')).toHaveCount(0);
	await page.getByTestId('toast-undo').getByRole('button', { name: 'Undo' }).click();
	await expect(value).toContainText('15 March 1990');

	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
	await line.getByRole('button', { name: 'Remove Birthday' }).click();
	await expect(value).toContainText('not entered');
	const sent = page.waitForResponse(
		(response) =>
			response.request().method() === 'POST' && response.url().includes('removeBirthday')
	);
	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	await sent;
	await page.clock.resume();
	await openDates(page, name);
	await expect(value).toContainText('not entered');
});

test('a birthday saved offline waits on its line and is stored once Stella is in reach', async ({
	page,
	context
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const name = `Mira Keller${runLetters()}`;
	await seedHousehold(page, [name]);

	const editor = await openDates(page, name);
	const line = editor.getByTestId('profile-birthday');
	await line.getByRole('button', { name: 'Enter' }).click();
	await fillDay(page, '14', '3', '1990');
	await context.setOffline(true);
	await page.getByTestId('birthday-form').getByRole('button', { name: 'Save' }).click();

	const kept = line.getByTestId('kept-birthday').locator('li');
	await expect(kept).toContainText('14 March 1990');
	await expect(kept).toHaveAttribute('data-outbox-state', 'pending');
	await expect(page.getByTestId('birthday-form')).toHaveCount(0);

	// Also in Home's outbox, naming the person and the day — seen there while the way to Stella is held shut.
	await page.route('**/api/commands', (route) => route.abort());
	await context.setOffline(false);
	await page.goto('/');
	const outbox = page.getByTestId('outbox');
	await expect(outbox).toContainText(`date for ${name}`);
	await expect(outbox).toContainText('14 March 1990');

	const sent = page.waitForResponse(
		(response) => response.url().endsWith('/api/commands') && response.request().method() === 'POST'
	);
	await page.unroute('**/api/commands');
	await page.reload();
	await sent;
	await openDates(page, name);
	await expect(line.getByTestId('birthday-value')).toContainText('14 March 1990');
	await expect(line.getByTestId('kept-birthday')).toHaveCount(0);
});

test('an age saved on a page opened before another page saved the day is refused, keeping the day', async ({
	page,
	context
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const name = `Jonas Frei${runLetters()}`;
	await seedHousehold(page, [name]);

	const editor = await openDates(page, name);
	const line = editor.getByTestId('profile-birthday');
	await line.getByRole('button', { name: 'Enter' }).click();

	const other = await context.newPage();
	const otherLine = (await openDates(other, name)).getByTestId('profile-birthday');
	await otherLine.getByRole('button', { name: 'Enter' }).click();
	await fillDay(other, '14', '3', '1990');
	await other.getByTestId('birthday-form').getByRole('button', { name: 'Save' }).click();
	await expect(otherLine.getByTestId('birthday-value')).toContainText('14 March 1990');

	await fillDay(page, '', '', '', '34');
	await page.getByTestId('birthday-form').getByRole('button', { name: 'Save' }).click();
	const form = page.getByTestId('birthday-form');
	await expect(form).toContainText('The birthday was changed meanwhile. Check it and save again.');
	// The form starts again on the birthday stored now, so the next save goes through.
	await expect(form.getByLabel('Day', { exact: true })).toHaveValue('14');
	await expect(form.getByLabel('Month', { exact: true })).toHaveValue('3');
	await expect(form.getByLabel('Year, if known')).toHaveValue('1990');
	await expect(form.getByLabel('or age')).toHaveValue('');
	await openDates(page, name);
	await expect(line.getByTestId('birthday-value')).toContainText('14 March 1990');
});

test('a birthday removed on a page opened before another page changed the day keeps the newer day', async ({
	page,
	context
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const name = `Paul Steiner${runLetters()}`;
	await seedHousehold(page, [name]);

	const line = (await openDates(page, name)).getByTestId('profile-birthday');
	await line.getByRole('button', { name: 'Enter' }).click();
	await fillDay(page, '14', '3', '1990');
	await page.getByTestId('birthday-form').getByRole('button', { name: 'Save' }).click();
	await expect(line.getByTestId('birthday-value')).toContainText('14 March 1990');

	const other = await context.newPage();
	const otherLine = (await openDates(other, name)).getByTestId('profile-birthday');
	await otherLine.getByRole('button', { name: 'Change birthday' }).click();
	await fillDay(other, '2', '10', '1984');
	await other.getByTestId('birthday-form').getByRole('button', { name: 'Save' }).click();
	await expect(otherLine.getByTestId('birthday-value')).toContainText('2 October 1984');
	await other.close();

	// The first page still shows 14 March; its removal names that day and is refused.
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
	await line.getByRole('button', { name: 'Remove Birthday' }).click();
	const sent = page.waitForResponse(
		(response) =>
			response.request().method() === 'POST' && response.url().includes('removeBirthday')
	);
	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	await sent;
	await page.clock.resume();
	await openDates(page, name);
	await expect(line.getByTestId('birthday-value')).toContainText('2 October 1984');
});

test('a day with an estimated age stays an estimate when it is opened and saved again', async ({
	page
}) => {
	await signIn(page);
	const name = `Jonas Frei${runLetters()}`;
	await seedHousehold(page, [name]);

	const editor = await openDates(page, name);
	const line = editor.getByTestId('profile-birthday');
	const value = line.getByTestId('birthday-value');
	const form = page.getByTestId('birthday-form');
	const guessed = form.getByLabel('The age is only estimated');

	await line.getByRole('button', { name: 'Enter' }).click();
	await expect(guessed).toBeDisabled();
	await fillDay(page, '14', '3', '', '34');
	await expect(guessed).toBeEnabled();
	await guessed.check();
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(value).toContainText('14 March');
	await expect(value).toContainText('about 34 years');

	// Opened and saved untouched: still an estimate, not a year worked out from the age.
	await line.getByRole('button', { name: 'Change birthday' }).click();
	await expect(form.getByLabel('Year, if known')).toHaveValue('');
	await expect(form.getByLabel('or age')).toHaveValue('34');
	await expect(guessed).toBeChecked();
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(value).toContainText('about 34 years');

	await openDates(page, name);
	await expect(value).toContainText('14 March');
	await expect(value).toContainText('about 34 years');

	// Without the tick the age makes a whole date.
	await line.getByRole('button', { name: 'Change birthday' }).click();
	await guessed.uncheck();
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(value).toContainText('14 March 2016');
	await expect(value).not.toContainText('about');
});

test('an age typed alone is ticked as an estimate and stays one when the day follows', async ({
	page
}) => {
	await signIn(page);
	const name = `Nora Vogt${runLetters()}`;
	await seedHousehold(page, [name]);

	const editor = await openDates(page, name);
	const line = editor.getByTestId('profile-birthday');
	const form = page.getByTestId('birthday-form');
	const guessed = form.getByLabel('The age is only estimated');

	await line.getByRole('button', { name: 'Enter' }).click();
	await form.getByLabel('or age').fill('34');
	await expect(guessed).toBeChecked();
	await expect(guessed).toBeDisabled();
	await form.getByLabel('Day', { exact: true }).fill('14');
	await form.getByLabel('Month', { exact: true }).fill('3');
	await expect(guessed).toBeChecked();
	await expect(guessed).toBeEnabled();
	await form.getByRole('button', { name: 'Save' }).click();
	const value = line.getByTestId('birthday-value');
	await expect(value).toContainText('14 March');
	await expect(value).toContainText('about 34 years');
});

test('a deceased person has no age on the birthday line and no switch for Home', async ({
	page
}) => {
	await signIn(page);
	const letters = runLetters();
	const year = `Otto Alt${letters}`;
	const day = `Greta Alt${letters}`;
	await seedHousehold(page, [year, day], [], {}, [], [], [year, day], {
		[year]: '1940',
		[day]: '1950-03-04'
	});

	const yearOnly = (await openDates(page, year)).getByTestId('profile-birthday');
	await expect(yearOnly.getByTestId('birthday-value')).toHaveText('around 1940');
	await expect(yearOnly.getByRole('checkbox')).toHaveCount(0);

	const dated = (await openDates(page, day)).getByTestId('profile-birthday');
	await expect(dated.getByTestId('birthday-value')).toHaveText('4 March 1950');
	await expect(dated.getByRole('checkbox')).toHaveCount(0);
	await dated.getByRole('button', { name: 'Change birthday' }).click();
	await expect(page.getByTestId('birthday-form')).not.toContainText('years');
});

for (const size of SIZES) {
	test(`the birthday line fits, keeps its date on one line and leaves the header in place at ${size.width}x${size.height}`, async ({
		page
	}) => {
		await signIn(page);
		const letters = runLetters();
		const name = `Paul Steiner${letters}`;
		await seedHousehold(
			page,
			[name],
			[],
			{},
			[],
			[],
			[],
			{ [name]: '1984-09-20' },
			{},
			{},
			{},
			{},
			[],
			{
				[name]: [
					{
						kind: 'custom',
						label: 'Day we first met on the long ferry crossing to the island',
						date: '2012-06-12',
						remind: true
					}
				]
			}
		);
		await page.setViewportSize(size);
		const editor = await openDates(page, name);
		const line = editor.getByTestId('profile-birthday');
		const header = editor.locator(':scope > span').first();
		await expect(line.getByTestId('birthday-value')).toContainText('20 September 1984');

		// One line for the date itself, whatever the width.
		const dateBox = await line.getByTestId('birthday-value').locator('span').first().boundingBox();
		expect(dateBox?.height ?? 999).toBeLessThan(28);
		// A long name wraps instead of being cut off.
		const custom = editor.getByTestId('dates-list').locator('li').first();
		await expect(custom).toContainText('Day we first met on the long ferry crossing to the island');
		const label = custom.locator('span').first();
		expect(await label.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
		await expectFitsWidth(page);

		const before = await header.boundingBox();
		await line.getByRole('button', { name: 'Change birthday' }).click();
		await expect(page.getByTestId('birthday-form')).toBeVisible();
		const after = await header.boundingBox();
		expect(after?.y).toBe(before?.y);
		await expectFitsWidth(page);

		await page.getByTestId('birthday-form').getByRole('button', { name: 'Cancel' }).click();
		await expectFitsWidth(page);
	});
}
