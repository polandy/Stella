import { expect, test, type Page } from './test';
import { appReady, fillDate, isoDaysAfter, serverToday, signIn } from './app';

// Home's rail, the People directory and the ⌘K palette (docs/dev/02 §2.12, §2.2, §2.22.1; docs/dev/05 §5.4), on the demo; Xenia Quillford is absent from the seed.

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

/** Birthdays in the next days, so *Coming up* passes the phone's cap; other specs add birthdays too, so callers read who leads, never their own row. */
async function addBirthdaysSoon(page: Page, names: string[]): Promise<void> {
	// The server's day, not the runner's (docs/dev/08 §8.4.2); a day or more ahead, so a run past midnight stays inside the horizon.
	const today = await serverToday(page);
	for (const [i, name] of names.entries()) {
		const [first, last] = name.split(' ');
		// A leap year, so a 29 February birthday is a real date to type into the field.
		const soon = isoDaysAfter(today, i + 2).slice(5);
		await page.goto('/contacts/new');
		await appReady(page);
		await page.getByLabel('First name').fill(first);
		await page.getByLabel('Last name').fill(last);
		await page.getByText('More — nickname, birthday').click();
		await fillDate(page.locator('form'), 'Birthday', `1992-${soon}`);
		await page.getByRole('button', { name: 'Add person' }).click();
		await expect(page.getByRole('heading', { name })).toBeVisible();
	}
	await page.goto('/');
}

test('holds no band about who has gone quiet in the rail', async ({ page }) => {
	// A birthday this week so the rail is there; the *To-dos* and *On this day* bands depend on other specs and are not asserted.
	await addBirthdaysSoon(page, ['Mira Quadri']);
	const rail = page.getByRole('complementary', { name: 'At a glance' });
	const comingUp = rail.getByRole('heading', { name: 'Coming up' });
	await expect(comingUp).toBeVisible();

	// The rendered text: a heading also holds the phone's folded line, hidden from `lg`.
	for (const heading of await rail.getByRole('heading', { level: 2 }).allInnerTexts()) {
		expect(['To-dos', 'Coming up', 'On this day']).toContain(heading.trim());
	}
	// A band's heading, not a divider inside a list: sentence case (docs/dev/05 §5.3).
	await expect(comingUp).toHaveCSS('text-transform', 'none');
});

test('sets the rail beside the stream while something is coming up', async ({ page }) => {
	// From lg the rail shows only with rows (docs/dev/05 §5.5); the empty side needs an empty calendar, which the shared seed cannot give.
	await addBirthdaysSoon(page, ['Nadia Quellmatt']);
	const rail = await page.getByRole('complementary', { name: 'At a glance' }).boundingBox();
	const stream = await page.getByTestId('stream').boundingBox();
	expect(rail!.x).toBeGreaterThanOrEqual(stream!.x + stream!.width);
	expect(rail!.y).toBeLessThan(stream!.y + stream!.height);
	// Its own 17 rem column, not whatever room is left over.
	expect(Math.round(rail!.width)).toBe(17 * 16);
});

test('finds a person by the nickname given when they were added', async ({ page }) => {
	await page.goto('/contacts/new');
	await page.getByLabel('First name').fill('Xenia');
	await page.getByLabel('Last name').fill('Quillford');
	await page.getByText('More — nickname, birthday').click();
	await page.getByLabel('Nickname').fill('Xeni');
	await page.getByRole('button', { name: 'Add person' }).click();
	// The nickname is part of the name it shapes (docs/dev/02 §2.2).
	await expect(page.getByRole('heading', { name: 'Xenia “Xeni” Quillford' })).toBeVisible();

	await page.goto('/contacts');
	const directory = page.getByTestId('people-directory');
	await expect(directory.getByRole('link', { name: /Hans Brunner/ })).toBeVisible();

	await page.getByPlaceholder('Find someone…').fill('xeni');

	await expect(directory.getByRole('link', { name: /Xenia “Xeni” Quillford/ })).toBeVisible();
	await expect(directory.getByRole('link', { name: /Hans Brunner/ })).toHaveCount(0);

	await page.getByPlaceholder('Find someone…').fill('nobody-by-this-name');
	await expect(page.getByRole('status').filter({ hasText: 'Nobody matches' })).toHaveText(
		/Nobody matches/
	);
});

test('jumps to a person from anywhere with ⌘K, type, Enter', async ({ page }) => {
	await page.goto('/circles');
	// The shortcut listens once the shell has mounted, the moment the trigger enables itself.
	await appReady(page);
	await page.keyboard.press('Control+k');
	const palette = page.getByRole('dialog', { name: 'Jump to' });
	await expect(palette).toBeVisible();

	await page.keyboard.type('Vreni');
	await expect(palette.getByRole('option', { name: /Vreni Zbinden/ })).toHaveAttribute(
		'aria-selected',
		'true'
	);
	await page.keyboard.press('Enter');

	await expect(page).toHaveURL(/\/contacts\/demo-c-vreni$/);
	await expect(page.getByRole('heading', { name: 'Vreni Zbinden' })).toBeVisible();
});

test.describe('on a phone', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('lays the rail out as one vertical list, with nothing off the right edge', async ({
		page
	}) => {
		// The band once scrolled sideways with most of it off screen (docs/dev/05 §5.5); an empty band could not overflow and would pass.
		await addBirthdaysSoon(page, ['Ilona Weber', 'Jonas Xavier', 'Karin Yerly', 'Livio Zbinden']);
		await expect(page.getByTestId('coming-up')).toBeVisible();

		const sideways = await page.evaluate(() => {
			const scrolls = (el: Element) => el.scrollWidth > el.clientWidth + 1;
			return {
				page: document.documentElement.scrollWidth > window.innerWidth + 1,
				bands: [...document.querySelectorAll('[data-testid="coming-up"] ul')].some(scrolls)
			};
		});
		expect(sideways).toEqual({ page: false, bands: false });
	});

	test('folds each rail section to one line until it is tapped', async ({ page }) => {
		await addBirthdaysSoon(page, ['Pirmin Quellet']);
		const toggle = page.getByTestId('coming-up-toggle');
		// The folded line names whoever leads the band, whatever other specs added.
		const row = page.getByTestId('coming-up').locator('li').first().locator('a').first();
		const first = (await row.textContent())!.trim();

		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		await expect(toggle).toContainText(/Coming up\s*\d+ · /);
		await expect(toggle).toContainText(first);
		await expect(row).toBeHidden();

		await toggle.click();
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		await expect(row).toBeVisible();
		// Open, the line is the heading alone: the rows say the rest.
		await expect(toggle).not.toContainText(first);

		await toggle.click();
		await expect(row).toBeHidden();
	});

	test('stops a band after three people and shows the rest on request', async ({ page }) => {
		await addBirthdaysSoon(page, [
			'Alina Nyffeler',
			'Bela Ostwald',
			'Cyril Pfister',
			'Dora Reinhardt'
		]);
		const comingUp = page.getByTestId('coming-up');
		// A phone folds each rail section to one line; the cap is what shows once it is open.
		await page.getByTestId('coming-up-toggle').click();
		// `getByRole` skips `display: none`, so rows past the cap are counted through the DOM.
		const rows = comingUp.locator('li');
		const total = await rows.count();
		expect(total).toBeGreaterThan(3);

		await expect(rows.filter({ visible: true })).toHaveCount(3);

		await comingUp.getByRole('button', { name: `Show all ${total}` }).click();

		await expect(rows.filter({ visible: true })).toHaveCount(total);
		await expect(comingUp.getByRole('button', { name: /Show all/ })).toHaveCount(0);
	});

	test('keeps the person search above the rail', async ({ page }) => {
		// The rail must not push the field off a phone's first screen; the birthdays make a rail to measure.
		await addBirthdaysSoon(page, ['Mara Aebi']);
		const bar = await page.getByRole('combobox', { name: 'Find a person…' }).boundingBox();
		const rail = await page.getByRole('complementary', { name: 'At a glance' }).boundingBox();
		expect(bar!.y).toBeLessThan(rail!.y);
	});

	test('puts the rail above the stream, which loads on without end', async ({ page }) => {
		// Seeded dates drift, so this makes its own (docs/dev/05 §5.5.1).
		await addBirthdaysSoon(page, ['Yannick Zwahlen']);
		await page.getByTestId('coming-up-toggle').click();

		await expect(page.getByTestId('coming-up').locator('li').first()).toBeVisible();

		const comingUp = await page.getByTestId('coming-up').boundingBox();
		const stream = await page.getByTestId('stream').boundingBox();
		expect(comingUp!.y).toBeLessThan(stream!.y);
	});

	test('the pencil in the tab bar opens the composer as a sheet', async ({ page }) => {
		await expect(page.getByTestId('compose-sheet')).toHaveCount(0);

		// The tab bar's pencil, not the rail's per-person links of the same name.
		await page.locator('nav').getByRole('link', { name: 'Write a moment' }).click();

		await expect(page.getByTestId('compose-sheet')).toBeVisible();
		await expect(page.getByLabel('What happened?')).toBeFocused();
	});
});

test('shows every row of the rail beside the stream on a desktop', async ({ page }) => {
	await addBirthdaysSoon(page, ['Elia Sutter', 'Fabio Trachsel', 'Gina Ulrich', 'Hilde Vogt']);
	const comingUp = page.getByTestId('coming-up');
	const rows = comingUp.locator('li');
	const total = await rows.count();
	expect(total).toBeGreaterThan(3);

	// From `lg` the rail is a column of its own: the cap and its button belong to the phone.
	await expect(rows.filter({ visible: true })).toHaveCount(total);
	await expect(comingUp.getByRole('button', { name: /Show all/ })).toHaveCount(0);
});
