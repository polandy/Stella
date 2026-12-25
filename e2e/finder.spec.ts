import { expect, test, type Page } from './test';
import { DEMO_ADMIN_PASSWORD, DEMO_MEMBER_EMAIL } from '../src/lib/server/db/demo-constants';
import { addPerson, addTag, appReady, openPerson, profileRow, signIn } from './app';
import { atPhoneLooks, expectFitsWidth } from './width';

// The one finder (docs/dev/02 §2.9; docs/dev/05 §5.4): the phone's Search tab and ⌘K, the people opened last on top; read-only.

const PIXEL_9_PRO = { width: 412, height: 915 };
const LENA = 'demo-c-lena';
/** Lena's description in the demo household, the line the People list shows under her name. */
const LENA_DESCRIPTION = '5. Klasse, spielt Klavier und turnt.';
const HINT = 'Type a name, a gift, or a word from a note.';

const palette = (page: Page) => page.getByRole('dialog', { name: 'Jump to' });
const field = (page: Page) =>
	palette(page).getByRole('combobox', { name: 'Find a person or anything written' });
const recent = (page: Page) => palette(page).getByRole('group', { name: 'Recently opened' });

/** Opens Lena's page, goes Home and leaves the palette to the caller. */
async function openLenaThenHome(page: Page): Promise<void> {
	await openPerson(page, /Lena Brunner/);
	await page.getByRole('link', { name: 'Home' }).first().click();
	await expect(page.getByRole('heading', { name: 'What happened?' })).toBeAttached();
}

/** Holds the next data of the page at `path` back until released; `asked` says it was requested. */
async function holdData(page: Page, path: string) {
	let ask!: () => void;
	const asked = new Promise<void>((resolve) => (ask = resolve));
	let release!: () => void;
	const released = new Promise<void>((resolve) => (release = resolve));
	await page.route(
		(url) => url.pathname === `${path}/__data.json`,
		async (route) => {
			ask();
			await released;
			await route.continue();
		}
	);
	return { asked, release };
}

test.describe('on a phone', () => {
	test.use({ viewport: PIXEL_9_PRO, hasTouch: true });

	test.beforeEach(async ({ page }) => {
		await signIn(page);
	});

	const openFinder = async (page: Page) => {
		await page.getByRole('navigation').getByRole('button', { name: 'Search' }).click();
		await expect(field(page)).toBeFocused();
	};

	test('offers the person opened last first, and Enter opens them', async ({ page }) => {
		await openLenaThenHome(page);
		await openFinder(page);

		const first = palette(page).getByRole('option').first();
		await expect(first).toHaveAccessibleName(/^Lena Brunner/);
		await expect(first).toHaveAttribute('aria-selected', 'true');
		await expect(recent(page).getByRole('option')).toHaveCount(1);
		await expect(palette(page).getByText(HINT)).toBeVisible();
		await expect(field(page)).toHaveAttribute('placeholder', 'Find a person, a gift, a note…');
		await field(page).press('Enter');

		await expect(page).toHaveURL(`/contacts/${LENA}`);
		await expect(palette(page)).toBeHidden();
	});

	test('shows the hint and the commands alone before anyone was opened', async ({ page }) => {
		await openFinder(page);

		await expect(palette(page).getByText(HINT)).toBeVisible();
		await expect(palette(page).getByRole('option').first()).toHaveAccessibleName('Write a moment');
		await expect(recent(page)).toHaveCount(0);
	});

	test('fills the screen, and Close closes it', async ({ page }) => {
		await openFinder(page);

		expect(await palette(page).boundingBox()).toEqual({ x: 0, y: 0, ...PIXEL_9_PRO });
		// Under 16 px a phone zooms into the field.
		await expect(field(page)).toHaveCSS('font-size', '16px');
		await palette(page).getByRole('button', { name: 'Close' }).click();
		await expect(palette(page)).toBeHidden();
	});

	test('closes when the member goes back', async ({ page }) => {
		await openLenaThenHome(page);
		await openFinder(page);

		await page.goBack();

		await expect(page).toHaveURL(`/contacts/${LENA}`);
		await expect(palette(page)).toBeHidden();
	});

	test('stays open when a page that was still loading arrives', async ({ page }) => {
		const people = await holdData(page, '/contacts');
		await page.getByRole('navigation').getByRole('link', { name: 'People' }).click();
		await people.asked;
		await openFinder(page);

		people.release();

		await expect(page.getByTestId('people-directory')).toBeAttached();
		await expect(field(page)).toBeVisible();
	});

	test('stays open when a back step that was still loading arrives', async ({ page }) => {
		await openLenaThenHome(page);
		const lena = await holdData(page, `/contacts/${LENA}`);
		// Not `goBack`, which may wait for the page this test is holding.
		await page.evaluate(() => history.back());
		await lena.asked;
		await openFinder(page);

		lena.release();

		await expect(page.locator('#section-relationships')).toBeAttached();
		await expect(field(page)).toBeVisible();
	});

	test('stays open when a back step waits for a removal to be sent', async ({ page }, testInfo) => {
		// An invented person, so no other spec sees the tag come and go.
		const last = `Undoer${testInfo.repeatEachIndex}`;
		await addPerson(page, 'Ottilie', last);
		await addTag(page, 'Zzz-finder-undo');
		await page.goto('/');
		await appReady(page);
		await openPerson(page, new RegExp(`Ottilie ${last}`));
		let ask!: () => void;
		const asked = new Promise<void>((resolve) => (ask = resolve));
		let release!: () => void;
		const released = new Promise<void>((resolve) => (release = resolve));
		await page.route(
			(url) => url.search.startsWith('?/removeTag'),
			async (route) => {
				ask();
				await released;
				await route.continue();
			}
		);
		const tags = await profileRow(page, 'Tags');
		await tags.getByRole('button', { name: 'Remove tag Zzz-finder-undo' }).click();

		// The shell takes the step back, sends the removal, then repeats the step itself.
		await page.evaluate(() => history.back());
		await asked;
		await openFinder(page);
		release();

		await expect(page.getByTestId('people-directory')).toBeAttached();
		await expect(field(page)).toBeVisible();
	});

	test('closes on going back before a slow page has arrived', async ({ page }) => {
		await openLenaThenHome(page);
		await openFinder(page);
		const lena = await holdData(page, `/contacts/${LENA}`);

		await page.evaluate(() => history.back());
		await lena.asked;

		await expect(palette(page)).toBeHidden();
		// Still the page it was asked from: the other one is held.
		await expect(page.getByTestId('stream')).toBeAttached();
		lena.release();
		await expect(page.locator('#section-relationships')).toBeAttached();
	});

	test('closes on going back while another page is still loading', async ({ page }) => {
		await openLenaThenHome(page);
		// SvelteKit tells a component nothing about a step taken during another navigation.
		const people = await holdData(page, '/contacts');
		await page.getByRole('navigation').getByRole('link', { name: 'People' }).click();
		await people.asked;
		await openFinder(page);

		await page.evaluate(() => history.back());

		await expect(page.locator('#section-relationships')).toBeAttached();
		await expect(palette(page)).toBeHidden();
		people.release();
	});

	test('closes when the member goes forward', async ({ page }) => {
		await openLenaThenHome(page);
		await page.goBack();
		await expect(page.locator('#section-relationships')).toBeAttached();
		await openFinder(page);

		await page.goForward();

		await expect(page.getByTestId('stream')).toBeAttached();
		await expect(palette(page)).toBeHidden();
	});

	test('leaves Home without a search field of its own', async ({ page }) => {
		// The neighbour first, so the absence is read on a drawn Home.
		await expect(page.getByTestId('stream')).toBeVisible();

		await expect(page.locator('#content').getByRole('combobox')).toHaveCount(0);
		await expect(page.locator('#content').getByRole('search')).toHaveCount(0);
	});

	test('lists the people a typed name matches, and a tap opens one', async ({ page }) => {
		await openFinder(page);
		await field(page).pressSequentially('lena');

		await expect(recent(page)).toHaveCount(0);
		await expect(palette(page).getByText(HINT)).toHaveCount(0);
		await palette(page)
			.getByRole('option', { name: /^Lena Brunner/ })
			.click();

		await expect(page).toHaveURL(`/contacts/${LENA}`);
	});

	test('moves through the rows with the arrow keys and opens the highlighted one', async ({
		page
	}) => {
		await openFinder(page);
		await field(page).pressSequentially('brunner');
		const options = palette(page).getByRole('option');
		await expect(options.first()).toHaveAttribute('aria-selected', 'true');

		await field(page).press('ArrowDown');
		await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
		const second = (await options.nth(1).getAttribute('href'))!;

		await field(page).press('Enter');
		await expect(page).toHaveURL(second);
	});

	test('says under each name who they are, within the phone’s width (docs/dev/02 §2.9)', async ({
		page
	}) => {
		await openFinder(page);
		await field(page).pressSequentially('lena');

		const description = palette(page)
			.getByRole('option', { name: /^Lena Brunner/ })
			.getByTestId('person-description');
		await expect(description).toHaveText(LENA_DESCRIPTION);
		await expect(description).toBeInViewport({ ratio: 1 });
	});

	test('lists the household pages while empty, and a tap opens one', async ({ page }) => {
		await openFinder(page);

		for (const name of ['All gift ideas', 'All to-dos', 'All outings', 'On this day']) {
			await expect(palette(page).getByRole('option', { name })).toBeAttached();
		}
		await palette(page).getByRole('option', { name: 'All gift ideas' }).click();

		await expect(page).toHaveURL('/gifts');
	});

	test('ends with the full search, which also reads notes', async ({ page }) => {
		await openFinder(page);
		await field(page).pressSequentially('garden gate');

		await palette(page)
			.getByRole('option', { name: /^Search everything for “garden gate”/ })
			.click();

		await expect(page).toHaveURL('/search?q=garden%20gate');
	});

	test('fits 320 and 412 px, light and dark', async ({ page }) => {
		await openLenaThenHome(page);
		await openFinder(page);

		await atPhoneLooks(page, async () => {
			await expect(recent(page).getByRole('option')).toBeInViewport({ ratio: 1 });
			await expect(palette(page).getByRole('button', { name: 'Close' })).toBeInViewport({
				ratio: 1
			});
			await expectFitsWidth(page);
		});
	});
});

test('shows the recently opened people in ⌘K’s centred box on a desktop', async ({ page }) => {
	await signIn(page);
	await openLenaThenHome(page);
	await appReady(page);

	await page.keyboard.press('Control+k');

	const lena = recent(page).getByRole('option', { name: /^Lena Brunner/ });
	await expect(lena.getByTestId('person-description')).toHaveText(LENA_DESCRIPTION);
	await expect(palette(page).getByRole('button', { name: 'Close' })).toBeHidden();
	const box = (await palette(page).boundingBox())!;
	const view = page.viewportSize()!;
	expect(box.width).toBeLessThan(view.width);
	expect(box.height).toBeLessThan(view.height);
	expect(Math.abs(box.x - (view.width - box.width) / 2)).toBeLessThanOrEqual(1);
});

test('keeps the composer at the top of Home on a desktop, with no person search', async ({
	page
}) => {
	await signIn(page);

	await expect(page.getByLabel('What happened?')).toBeVisible();
	await expect(page.locator('#content').getByRole('search')).toHaveCount(0);
});

test.describe('gifts, to-dos and moments under the people (docs/dev/02 §2.9)', () => {
	test.beforeEach(async ({ page }) => {
		await signIn(page);
	});

	const openFinder = async (page: Page) => {
		await page.goto('/circles');
		await appReady(page);
		await page.keyboard.press('Control+k');
		await expect(field(page)).toBeFocused();
	};

	test('finds a gift idea by its title, and Enter opens the person’s Gifts', async ({ page }) => {
		const letters = Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) =>
			String.fromCharCode(97 + (byte % 26))
		).join('');
		await addPerson(page, 'Quirin', `Finder${letters}`);
		const card = page.locator('#section-gifts');
		await card.getByRole('button', { name: 'Idea', exact: true }).click();
		const form = card.getByTestId('gift-form');
		await form.getByLabel('What?').fill(`Telescope ${letters}`);
		await form.getByRole('button', { name: 'Save' }).click();
		await expect(card.getByTestId('gift-ideas').locator('li', { hasText: letters })).toHaveCount(1);

		await openFinder(page);
		await field(page).fill(letters.slice(0, 6));
		const row = palette(page).getByRole('option', { name: /Gift for Quirin · Idea/ });
		await expect(row).toBeVisible();
		await expect(row).toContainText(`Telescope ${letters}`);
		await expect(palette(page).getByText('In gifts, to-dos and moments')).toBeVisible();
		await field(page).press('Enter');

		await expect(palette(page)).toBeHidden();
		await expect(page.getByRole('heading', { name: `Quirin Finder${letters}` })).toBeVisible();
		await expect(page).toHaveURL(/\/contacts\/[^/#]+(#section-gifts)?$/);
	});

	test('another member finds a shared gift in the finder, never a private one', async ({
		page,
		browser
	}) => {
		const letters = Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) =>
			String.fromCharCode(97 + (byte % 26))
		).join('');
		await addPerson(page, 'Odette', `Finder${letters}`);
		const card = page.locator('#section-gifts');
		for (const [title, isPrivate] of [
			[`Shared ${letters}`, false],
			[`Secret ${letters}`, true]
		] as const) {
			await card.getByRole('button', { name: 'Idea', exact: true }).click();
			const form = card.getByTestId('gift-form');
			await form.getByLabel('What?').fill(title);
			if (isPrivate) await form.getByText('Private', { exact: true }).click();
			await form.getByRole('button', { name: 'Save' }).click();
			await expect(card.getByTestId('gift-ideas')).toContainText(title);
		}

		await openFinder(page);
		await field(page).fill(letters);
		await expect(palette(page).getByRole('option', { name: /Gift for Odette/ })).toHaveCount(2);

		const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
		const nina = await context.newPage();
		await nina.goto('/login');
		await nina.getByLabel('Email').fill(DEMO_MEMBER_EMAIL);
		await nina.getByLabel('Password').fill(DEMO_ADMIN_PASSWORD);
		await nina.getByRole('button', { name: 'Sign in', exact: true }).click();
		await expect(nina.getByRole('heading', { name: 'What happened?' })).toBeVisible();
		await appReady(nina);
		await openFinder(nina);
		await field(nina).fill(letters);
		// Positive control: the shared one is listed, so the private one's absence is the rule.
		const rows = palette(nina).getByRole('option', { name: /Gift for Odette/ });
		await expect(rows).toHaveCount(1);
		await expect(rows).toContainText(`Shared ${letters}`);
		await expect(palette(nina)).not.toContainText(`Secret ${letters}`);
		await context.close();
	});

	test('offers to add a name nobody has, and opens the form with it filled', async ({ page }) => {
		await openFinder(page);
		await field(page).fill('Zoltan Quuxbert');
		const add = palette(page).getByRole('option', {
			name: 'Add “Zoltan Quuxbert” as a new person'
		});
		await expect(add).toBeVisible();
		await expect(
			palette(page).getByText('Nobody and nothing matches “Zoltan Quuxbert”.')
		).toBeVisible();
		await add.click();

		await expect(page).toHaveURL(/\/contacts\/new\?name=Zoltan\+Quuxbert$/);
		await expect(page.getByLabel('First name')).toHaveValue('Zoltan');
		await expect(page.getByLabel('Last name')).toHaveValue('Quuxbert');
	});

	test('says so when the search cannot be reached, and still finds people', async ({ page }) => {
		await page.route('**/search/quick?*', (route) => route.abort());
		await openFinder(page);
		await field(page).fill('Lena');
		await expect(
			palette(page).getByText('Search is not reachable right now. People are still found.')
		).toBeVisible();
		await expect(palette(page).getByRole('option', { name: /^Lena Brunner/ })).toBeVisible();
	});

	test('the top row stays highlighted when hits arrive, so Enter opens the first hit', async ({
		page
	}) => {
		let release!: () => void;
		const released = new Promise<void>((resolve) => (release = resolve));
		await page.route('**/search/quick?*', async (route) => {
			await released;
			await route.fulfill({
				json: {
					gifts: [
						{ id: 'g1', href: '/circles', title: 'Quuxbert kettle', line: 'Gift for X · Idea' }
					],
					todos: [],
					moments: []
				}
			});
		});
		await openFinder(page);
		await field(page).fill('Zoltan Quuxbert');
		const top = palette(page).getByRole('option').first();
		await expect(
			palette(page).getByRole('option', { name: /Add “Zoltan Quuxbert”/ })
		).toBeVisible();
		await expect(top).toHaveAttribute('aria-selected', 'true');
		release();
		const hit = palette(page).getByRole('option', { name: /Quuxbert kettle/ });
		await expect(hit).toHaveAttribute('aria-selected', 'true');
		await expect(palette(page).getByRole('option', { selected: true })).toHaveCount(1);
	});

	test('offline sends no request and says so, people are still found', async ({
		page,
		context
	}) => {
		let asked = 0;
		await page.route('**/search/quick?*', (route) => {
			asked += 1;
			return route.continue();
		});
		await openFinder(page);
		await context.setOffline(true);
		await field(page).fill('Lena');
		await expect(
			palette(page).getByText('Search is not reachable right now. People are still found.')
		).toBeVisible();
		await expect(palette(page).getByRole('option', { name: /^Lena Brunner/ })).toBeVisible();
		expect(asked).toBe(0);
		await context.setOffline(false);
	});

	test('nine long hits fit the phone, light and dark', async ({ page }) => {
		const hit = (kind: string, n: number) => ({
			id: `${kind}${n}`,
			href: '/',
			title: `A very long ${kind} title that keeps going and going ${'word'.repeat(12)}`,
			line: `${kind} line that is also long enough to need cutting ${'x'.repeat(40)}`
		});
		await page.route('**/search/quick?*', (route) =>
			route.fulfill({
				json: {
					gifts: [1, 2, 3].map((n) => hit('gift', n)),
					todos: [1, 2, 3].map((n) => hit('todo', n)),
					moments: [1, 2, 3].map((n) => ({ ...hit('moment', n), visibility: 'shared' }))
				}
			})
		);
		await openFinder(page);
		await field(page).fill('long');
		await expect(
			palette(page).getByRole('option', { name: /A very long moment title/ })
		).toHaveCount(3);

		await atPhoneLooks(page, async () => {
			await expect(
				palette(page).getByRole('option', { name: /A very long gift title/ })
			).toHaveCount(3);
			await expectFitsWidth(page);
		});
	});
});
