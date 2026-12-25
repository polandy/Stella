import { expect, test, type Locator, type Page } from './test';
import { addPerson, appReady, signIn } from './app';
import { atPhoneLooks } from './width';

// An address that leads nowhere lands on Stella's own screen with the way back (docs/dev/design/screens/across-screens.md), and small controls answer a fingertip (docs/dev/05 §5.9); Immich's case is in `stranded.test.ts`.

const PIXEL_9_PRO = { width: 412, height: 915 };

/** How far off a control's centre a fingertip still lands on it: half of 44 px, less a hair. */
const FINGER_REACH = 20;

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

const stranded = (page: Page) => page.getByTestId('stranded');

test.describe('an address that leads nowhere', () => {
	test.beforeEach(async ({ page }) => {
		await signIn(page);
	});

	// A *not found* page renders in the shell; an unmatched address, `/settings/…` included, gets the same screen without it.
	for (const { path, place, heading, way, href, inShell } of [
		{
			path: '/contacts/does-not-exist',
			place: 'person',
			heading: 'This person is no longer here',
			way: 'All people',
			href: '/contacts',
			inShell: true
		},
		{
			path: '/circles/does-not-exist',
			place: 'circle',
			heading: 'This circle is no longer here',
			way: 'All circles',
			href: '/circles',
			inShell: true
		},
		{
			path: '/settings/does-not-exist',
			place: 'settings',
			heading: 'This setting does not exist',
			way: 'Settings',
			href: '/settings',
			inShell: false
		}
	]) {
		test(`a missing ${place} offers the way to its list`, async ({ page }) => {
			const response = await page.goto(path);
			expect(response?.status()).toBe(404);
			await expect(stranded(page)).toHaveAttribute('data-place', place);
			await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
			await expect(page.getByTestId('top-bar')).toHaveCount(inShell ? 1 : 0);

			await stranded(page).getByRole('link', { name: way }).click();
			await expect(page).toHaveURL(href);
		});
	}

	test('an address outside the app gets the same screen without the shell', async ({ page }) => {
		const response = await page.goto('/nowhere');
		expect(response?.status()).toBe(404);
		await expect(stranded(page)).toHaveAttribute('data-place', 'elsewhere');
		await expect(
			page.getByRole('heading', { level: 1, name: 'This page does not exist' })
		).toBeVisible();
		await expect(page.getByTestId('top-bar')).toHaveCount(0);

		await stranded(page).getByRole('link', { name: 'Home' }).click();
		await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
	});
});

test.describe('on a phone', () => {
	test.use({ viewport: PIXEL_9_PRO, hasTouch: true, isMobile: true });

	test.beforeEach(async ({ page }) => {
		await signIn(page);
		expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
	});

	/** Whether a tap `dx`, `dy` off `target`'s centre lands on it. */
	async function landsOn(target: Locator, dx: number, dy: number): Promise<boolean> {
		const box = await target.boundingBox();
		if (!box) throw new Error('the control has no layout');
		const x = box.x + box.width / 2 + dx;
		const y = box.y + box.height / 2 + dy;
		return target.evaluate(
			(element, [px, py]) => {
				const hit = document.elementFromPoint(px, py);
				// The control or something inside it — never a row around it that holds it too.
				return hit !== null && element.contains(hit);
			},
			[x, y]
		);
	}

	/** True when a fingertip `FINGER_REACH` off-centre in every direction lands on `target`. */
	async function answersAFingertip(target: Locator): Promise<boolean[]> {
		const r = FINGER_REACH;
		return Promise.all(
			[
				[r, 0],
				[-r, 0],
				[0, r],
				[0, -r]
			].map(([dx, dy]) => landsOn(target, dx, dy))
		);
	}

	test('a to-do’s tick box answers a fingertip around it', async ({ page }) => {
		const letters = runLetters();
		await addPerson(page, 'Tippa', `Haldimann${letters}`);
		const card = page.locator('#section-todos');
		await card.getByRole('button', { name: 'Add', exact: true }).click();
		const form = card.getByTestId('todo-form');
		const title = `Bring the ladder back ${letters}`;
		await form.getByLabel('What is still to do?').fill(title);
		await form.getByRole('button', { name: 'Save' }).click();

		const tick = page.getByRole('checkbox', { name: `Done: ${title}`, exact: true });
		await expect(tick).toBeVisible();
		// The label around the box is what takes the tap.
		expect(await answersAFingertip(tick.locator('xpath=..'))).toEqual([true, true, true, true]);
	});

	test('a moment’s pencil and × each answer a fingertip, never the other’s', async ({ page }) => {
		const letters = runLetters();
		await addPerson(page, 'Tippa', `Wenger${letters}`);
		await page.goto(`${new URL(page.url()).pathname}/journal`);
		await appReady(page);
		const text = `Coffee on the terrace ${letters}`;
		await page.getByRole('button', { name: 'Write a moment' }).click();
		await page.getByRole('textbox', { name: 'Moment', exact: true }).fill(text);
		await page.getByRole('button', { name: 'Save moment' }).click();
		await expect(page.getByText(text)).toBeVisible();

		const edit = page.getByRole('button', { name: 'Edit moment' });
		const remove = page.getByRole('button', { name: 'Delete moment' });
		expect(await answersAFingertip(edit)).toEqual([true, true, true, true]);
		expect(await answersAFingertip(remove)).toEqual([true, true, true, true]);

		// Their squares sit side by side: the gap between the two is wider than the reach.
		const [a, b] = [await edit.boundingBox(), await remove.boundingBox()];
		if (!a || !b) throw new Error('the moment’s actions have no layout');
		expect(b.x + b.width / 2 - (a.x + a.width / 2)).toBeGreaterThanOrEqual(2 * 22);
	});

	test('Add person’s share switch is a full fingertip tall', async ({ page }) => {
		await page.goto('/contacts/new');
		await appReady(page);
		const share = page.getByRole('switch', { name: 'Share with household' });
		await expect(share).toBeChecked();
		const pill = await share.locator('xpath=..').boundingBox();
		if (!pill) throw new Error('the share switch has no layout');
		expect(pill.height).toBeGreaterThanOrEqual(44);
	});
});

// The bar, the sidebar and where *Add person* stands: docs/dev/design/5.3-5.4-typography-and-layout.md §5.4 and docs/dev/design/screens/people-list.md.

/** The phone's tab bar; the sidebar's *Main* is not displayed at this width. */
const phoneBar = (page: Page) => page.getByRole('navigation', { name: /^(Main|Hauptnavigation)$/ });

const banner = (page: Page) => page.getByRole('banner');

test.describe('the phone’s five places', () => {
	test.use({ viewport: PIXEL_9_PRO, hasTouch: true });

	test.beforeEach(async ({ page }) => {
		await signIn(page);
	});

	test('the bar holds Home, People, Write a moment, Coming up, Search in this order', async ({
		page
	}) => {
		const places = phoneBar(page).locator(':scope > *');
		await expect(places).toHaveCount(5);
		for (const [i, name] of ['Home', 'People', 'Write a moment', 'Coming up', 'Search'].entries())
			await expect(places.nth(i)).toHaveAccessibleName(name);
		await expect(places.nth(0)).toHaveAttribute('aria-current', 'page');
	});

	test('marks People on a person’s page and no place on Settings', async ({ page }) => {
		await page.goto('/contacts/demo-c-hans');
		const current = phoneBar(page).locator('[aria-current="page"]');
		await expect(current).toHaveAccessibleName('People');

		await page.goto('/settings');
		await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
		await expect(current).toHaveCount(0);
	});

	test('Search opens the palette and Escape closes it', async ({ page }) => {
		const search = phoneBar(page).getByRole('button', { name: 'Search' });
		const palette = page.getByRole('dialog', { name: 'Jump to' });
		await expect(search).toBeEnabled();
		await search.click();
		await expect(palette).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(palette).toBeHidden();

		// A phone's palette fills the screen, so *Close* stands where the backdrop was.
		await search.click();
		await expect(palette).toBeVisible();
		await palette.getByRole('button', { name: 'Close' }).click();
		await expect(palette).toBeHidden();

		await search.click();
		await palette.getByRole('option', { name: 'All to-dos' }).click();
		await expect(page).toHaveURL('/todos');
		await expect(palette).toBeHidden();
		await expect(search).toBeEnabled();
	});

	test('Coming up opens its page', async ({ page }) => {
		const tab = phoneBar(page).getByRole('link', { name: 'Coming up' });
		await tab.click();
		await expect(page).toHaveURL('/coming');
		await expect(tab).toHaveAttribute('aria-current', 'page');
	});

	test('the top bar of a phone has no Add person and no search button, the People page has Add person', async ({
		page
	}) => {
		for (const path of ['/', '/contacts', '/contacts/demo-c-hans', '/todos']) {
			await page.goto(path);
			await appReady(page);
			await expect(banner(page).getByRole('link', { name: 'Settings' })).toBeVisible();
			await expect(banner(page).getByRole('link', { name: 'Add person' })).toHaveCount(0);
			await expect(banner(page).getByRole('button', { name: 'Search' })).toHaveCount(0);
		}
		await page.goto('/contacts');
		await expect(page.getByRole('main').getByRole('link', { name: 'Add person' })).toBeVisible();
	});

	test('Add person on the People page opens the form', async ({ page }) => {
		await page.goto('/contacts');
		await page.getByRole('main').getByRole('link', { name: 'Add person' }).click();
		await expect(page).toHaveURL('/contacts/new');
		await expect(page.getByLabel('First name')).toBeVisible();
	});

	test('the People page takes Add person away while selecting', async ({ page }) => {
		await page.goto('/contacts');
		await appReady(page);
		const main = page.getByRole('main');
		const add = main.getByRole('link', { name: 'Add person' });
		await expect(add).toBeVisible();

		await main.getByRole('button', { name: 'More for people' }).click();
		await page.getByRole('menuitem', { name: 'Set last name for several…' }).click();
		await expect(main.getByRole('button', { name: 'Cancel' })).toBeVisible();
		await expect(add).toHaveCount(0);

		await main.getByRole('button', { name: 'Cancel' }).click();
		await expect(add).toBeVisible();
	});
});

/** Each tab's label fits its place, and the five places stand level. */
async function expectWholeLabels(page: Page, labels: string[]): Promise<void> {
	const bar = phoneBar(page);
	await expect(bar.getByTestId('tab-label')).toHaveText(labels);
	const cut = await bar
		.getByTestId('tab-label')
		.evaluateAll((all) =>
			all.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent)
		);
	expect(cut).toEqual([]);
	const tops = await bar
		.locator(':scope > *')
		.evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().top)));
	expect(tops).toHaveLength(5);
	expect(new Set(tops).size).toBe(1);
}

/** Every page that has a current tab of its own, at each phone size and scheme. */
async function expectBarFits(page: Page, labels: string[]): Promise<void> {
	for (const path of ['/', '/contacts', '/coming']) {
		await page.goto(path);
		// Not `appReady`, which knows the English name only; the bar's one button is Search.
		await expect(phoneBar(page).getByRole('button')).toBeEnabled();
		await expect(page.locator('#stella-welcome')).toHaveCount(0);
		await atPhoneLooks(page, () => expectWholeLabels(page, labels));
	}
}

test.describe('the bar’s labels', () => {
	test.use({ viewport: PIXEL_9_PRO, hasTouch: true });

	test('are whole in English at 320 and 412 px, light and dark', async ({ page }) => {
		await signIn(page);
		await expectBarFits(page, ['Home', 'People', 'Coming up', 'Search']);
	});

	test.describe('in German', () => {
		/** The choice lives in the shared profile, so it is handed back in English. */
		async function chooseLanguage(page: Page, language: string, heading: string): Promise<void> {
			await page.goto('/settings');
			await page.getByRole('button', { name: language }).click();
			await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
		}

		test.afterEach(async ({ page }) => {
			await chooseLanguage(page, 'English', 'Settings');
		});

		test('are whole too, Kommt bald being the longest', async ({ page }) => {
			await signIn(page);
			await chooseLanguage(page, 'Deutsch', 'Einstellungen');
			await expectBarFits(page, ['Start', 'Menschen', 'Kommt bald', 'Suche']);
		});
	});
});

test.describe('the desktop sidebar', () => {
	test.use({ viewport: { width: 1280, height: 800 } });

	test('the People page does not repeat the top bar’s Add person', async ({ page }) => {
		await signIn(page);
		await page.goto('/contacts');
		await expect(banner(page).getByRole('link', { name: 'Add person' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'People', exact: true })).toBeVisible();
		await expect(page.getByRole('main').getByRole('link', { name: 'Add person' })).toBeHidden();
	});

	test('Circles and Map stand under People in the sidebar', async ({ page }) => {
		await signIn(page);
		const main = page.getByRole('navigation', { name: 'Main' });
		await expect(main.getByRole('link')).toHaveText(['Home', 'People', 'Circles', 'Map']);
		const people = main.getByRole('link', { name: 'People' });
		const circles = main.getByRole('link', { name: 'Circles' });
		// The sub-entry's words start where the parent's do, past the icon.
		const textStart = (link: Locator) =>
			link.evaluate((el) => {
				const range = document.createRange();
				range.selectNodeContents([...el.childNodes].findLast((n) => n.textContent?.trim())!);
				return range.getBoundingClientRect().left;
			});
		expect(Math.abs((await textStart(circles)) - (await textStart(people)))).toBeLessThan(2);

		await circles.click();
		await expect(page).toHaveURL('/circles');
		await expect(circles).toHaveAttribute('aria-current', 'page');
		await expect(people).not.toHaveAttribute('aria-current', 'page');

		const more = page.getByRole('navigation', { name: 'More' });
		await expect(more.getByRole('link')).toHaveText([
			'Coming up',
			'To-dos',
			'Gifts',
			'Outings',
			'Settings'
		]);
	});
});
