import { expect, test, type Locator, type Page } from './test';
import { addPerson, appReady, fillDate, openPerson, signIn } from './app';
import { LINK, seedHousehold } from './seed';
import { atPhoneLooks, expectFitsWidth } from './width';

// Hit areas (docs/dev/05 §5.9): on a phone a small control answers a 44 px square; the density follows the width (docs/dev/05 §5.8).

const MIN_HIT = 44;

/** The size a control answers a tap in: its own box, or the square its ::after reaches past it. */
async function hitArea(target: Locator): Promise<{ width: number; height: number }> {
	return target.evaluate((el) => {
		const own = el.getBoundingClientRect();
		const after = getComputedStyle(el, '::after');
		const reach = (value: string, fallback: number) =>
			after.content === 'none' ? fallback : Number.parseFloat(value) || fallback;
		return {
			width: Math.max(own.width, reach(after.width, 0)),
			height: Math.max(own.height, reach(after.height, 0))
		};
	});
}

async function expectTappable(target: Locator): Promise<void> {
	await expect(target).toBeVisible();
	const { width, height } = await hitArea(target);
	expect(width).toBeGreaterThanOrEqual(MIN_HIT);
	expect(height).toBeGreaterThanOrEqual(MIN_HIT);
}

/** The control's own box, without the square its ::after reaches. */
async function drawnSize(target: Locator): Promise<{ width: number; height: number }> {
	await expect(target).toBeVisible();
	return target.evaluate((el) => {
		const { width, height } = el.getBoundingClientRect();
		return { width, height };
	});
}

/** Taps at the corners of the 44 px square around the control land on it, so no neighbour or clipping box takes them. */
async function expectSquareAnswers(target: Locator): Promise<void> {
	await expect(target).toBeVisible();
	const missed = await target.evaluate((el, side) => {
		el.scrollIntoView({ block: 'center' });
		const box = el.getBoundingClientRect();
		const reach = side / 2 - 0.5;
		return [-reach, reach].flatMap((dx) =>
			[-reach, reach].flatMap((dy) => {
				const hit = document.elementFromPoint(
					box.left + box.width / 2 + dx,
					box.top + box.height / 2 + dy
				);
				return el.contains(hit) ? [] : [`${dx},${dy}: ${hit?.outerHTML.slice(0, 120)}`];
			})
		);
	}, MIN_HIT);
	expect(missed).toEqual([]);
}

async function addPrivateNote(page: Page, first: string): Promise<void> {
	await addPerson(page, first, 'Button');
	const notes = page.locator('#section-notes');
	await notes.getByRole('button', { name: 'Add note' }).click();
	await page.getByRole('textbox', { name: 'Note' }).fill('Only mine');
	await notes.getByText('Private', { exact: true }).click();
	await notes.getByRole('button', { name: 'Add note' }).click();
}

async function writeMoment(page: Page): Promise<void> {
	await page.getByRole('link', { name: 'Open journal' }).click();
	await appReady(page);
	await page.getByRole('button', { name: 'Write a moment' }).click();
	const form = page.locator('form[action="?/save"]');
	await fillDate(form, 'Day', '2025-08-02');
	await form
		.getByRole('textbox', { name: 'Moment', exact: true })
		.fill('Im Marzili gebadet #Tapziel ');
	await page.getByRole('button', { name: 'Save moment' }).click();
	await expect(form).toBeHidden();
}

test.describe('on a phone', () => {
	test.use({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });

	test.beforeEach(async ({ page }) => {
		await signIn(page);
	});

	test('a to-do tick, a moment’s edit and delete and an inline #tag each answer a 44 px square', async ({
		page
	}) => {
		await addPerson(page, 'Tapia', 'Hitbox');
		const card = page.locator('#section-todos');
		await card.getByRole('button', { name: 'Add', exact: true }).click();
		const todo = card.getByTestId('todo-form');
		await todo.getByLabel('What is still to do?').fill('Tap me');
		await todo.getByRole('button', { name: 'Save' }).click();
		// The label around the box carries the square; an input has no ::after.
		await expectTappable(page.getByTestId('todo-tick').locator('xpath=..'));

		await writeMoment(page);
		await expectTappable(page.getByRole('button', { name: 'Edit moment' }));
		await expectTappable(page.getByRole('button', { name: 'Delete moment' }));
		await expectTappable(page.locator('.note-body a.hashtag', { hasText: '#Tapziel' }));
	});

	test('an inline @-mention in a note answers a 44 px square', async ({ page }) => {
		await addPerson(page, 'Mentia', 'Hitbox');
		await page.getByRole('button', { name: 'Add note' }).click();
		const field = page.getByRole('textbox', { name: 'Note' });
		await field.fill('Briefkasten mit ');
		await field.pressSequentially('@Kurt');
		await page.getByTestId('mention-picker').getByRole('option', { name: 'Kurt Lehmann' }).click();
		await page.getByRole('button', { name: 'Add note' }).click();
		await expect(page.getByTestId('toast-notice')).toContainText('Saved');
		await expectTappable(page.locator('.note-body a.mention').first());
	});

	test('the map starts spacious on a phone', async ({ page }) => {
		await page.goto('/graph?center=demo-c-hans&full=1');
		await expect(page.getByRole('application', { name: 'Relationship map' })).toBeVisible();
		await page.getByRole('button', { name: 'Filter' }).click();
		await expect(page.getByRole('menuitemradio', { name: 'Spacious' })).toHaveAttribute(
			'aria-checked',
			'true'
		);
	});
});

test.describe('bar and filled buttons on a touch screen', () => {
	test.use({ viewport: { width: 412, height: 915 }, hasTouch: true });

	test.beforeEach(async ({ page }) => {
		await signIn(page);
	});

	test('the top bar’s controls answer a 44 px tap', async ({ page }) => {
		const bar = page.getByTestId('top-bar');
		// The lock is in the bar only on a page that holds something private.
		await addPrivateNote(page, 'Locka');
		const lock = bar.getByTestId('veil-lock');
		await expectTappable(lock);
		await lock.click();
		await expect(lock).toHaveAccessibleName(/again/i);
		await expectTappable(lock);
		await openPerson(page, /Hans/);
		await expectTappable(bar.getByRole('link', { name: 'Settings' }));
		await expectTappable(bar.getByTestId('back-crumb'));
		// On a phone Search is a tab and *Add person* is on the People page.
		const tabs = page.getByRole('navigation', { name: 'Main' });
		await expectTappable(tabs.getByRole('button', { name: 'Search' }));
		await page.goto('/contacts');
		await appReady(page);
		await expectTappable(page.getByRole('main').getByRole('link', { name: 'Add person' }));
		await page.goto('/');
		await appReady(page);
		await expectTappable(bar.getByRole('link', { name: 'Stella home' }));
		await page.setViewportSize({ width: 820, height: 1180 });
		await expectTappable(bar.getByRole('button', { name: 'Search' }));
		await expectTappable(bar.getByRole('link', { name: 'Add person' }));
		await openPerson(page, /Hans/);
		await expectTappable(
			bar.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link').first()
		);
	});

	test('Write a moment on a person’s page is 44 px high', async ({ page }) => {
		await openPerson(page, /Hans/);
		await expectTappable(page.getByRole('main').getByRole('link', { name: 'Write a moment' }));
	});

	test('a card’s filled button is 44 px high', async ({ page }) => {
		await addPerson(page, 'Filla', 'Button');
		const gifts = page.locator('#section-gifts');
		// A ghost button with words keeps its drawn size and reaches the square past it.
		const add = gifts.getByRole('button', { name: 'Idea', exact: true });
		await expectTappable(add);
		await add.click();
		const idea = gifts.getByTestId('gift-form');
		await expectTappable(idea.getByRole('button', { name: 'Save' }));
		const todos = page.locator('#section-todos');
		await todos.getByRole('button', { name: 'Add', exact: true }).click();
		await expectTappable(todos.getByTestId('todo-form').getByRole('button', { name: 'Save' }));
	});

	test('a small secondary button in a list is 44 px high', async ({ page }) => {
		await page.goto('/gifts');
		await appReady(page);
		await expectTappable(page.getByTestId('gift-bought').first());
	});

	test('an icon-only filled button is drawn 44 px wide', async ({ page }) => {
		await page.goto('/gifts/stock?add');
		await appReady(page);
		for (const name of ['One fewer', 'One more']) {
			const { width, height } = await drawnSize(page.getByRole('button', { name }));
			expect(width).toBeGreaterThanOrEqual(MIN_HIT);
			expect(height).toBeGreaterThanOrEqual(MIN_HIT);
		}
	});

	test('the last-name menu items are drawn 44 px high', async ({ page }, testInfo) => {
		// A parent's name outranks a partner's, so the partner's is the row's alternative.
		const tag = String.fromCharCode(97 + testInfo.repeatEachIndex);
		const child = `Menuchild${tag}`;
		const parent = `Pa Menuparent${tag}`;
		const partner = `Po Menupartner${tag}`;
		await seedHousehold(
			page,
			[child, parent, partner],
			[
				{ from: parent, to: child, type: LINK.parentOf },
				{ from: child, to: partner, type: LINK.partnerOf }
			]
		);
		await page.goto('/settings/last-names');
		await appReady(page);
		const group = page
			.getByTestId('last-name-group')
			.filter({ has: page.getByRole('heading', { name: new RegExp(`^Menuparent${tag}`) }) });
		await group.getByLabel(`More for ${child}`).click();
		for (const name of [new RegExp(`Menupartner${tag}`), `Not Menuparent${tag}`, 'No last name']) {
			const { height } = await drawnSize(group.getByRole('button', { name }));
			expect(height).toBeGreaterThanOrEqual(MIN_HIT);
		}
		await expectFitsWidth(page);
	});

	test('every ⋯ beside a screen’s actions answers a 44 px square', async ({ page }) => {
		const screens = [
			{
				path: '/contacts/demo-c-hans',
				menus: [
					'More actions',
					'More for these relationships',
					'More for gifts',
					'More for outings'
				]
			},
			{ path: '/contacts', menus: ['More for people'] },
			{ path: '/circles/demo-circle-turnverein', menus: ['More actions'] }
		];
		for (const size of [
			{ width: 360, height: 800 },
			{ width: 390, height: 844 },
			{ width: 1194, height: 834 }
		]) {
			await page.setViewportSize(size);
			for (const { path, menus } of screens) {
				await page.goto(path);
				await appReady(page);
				for (const name of menus) {
					await expectSquareAnswers(page.getByRole('button', { name, exact: true }));
				}
				// The icon-only add sits beside a ⋯, so neither square may take from the other.
				if (path === '/contacts/demo-c-hans') {
					await expectSquareAnswers(
						page.getByRole('button', { name: 'Add relationship', exact: true })
					);
				}
				await expectFitsWidth(page);
			}
		}
	});

	test('nothing scrolls sideways with the taller buttons', async ({ page }) => {
		const shown = async () => {
			await expect(page.getByTestId('top-bar')).toBeVisible();
		};
		for (const path of ['/', '/contacts', '/gifts']) {
			await page.goto(path);
			await appReady(page);
			await atPhoneLooks(page, shown);
		}
		await openPerson(page, /Hans/);
		await atPhoneLooks(page, shown);
	});

	test('nothing reaches past the viewport, phone to tablet', async ({ page }) => {
		const sizes = [
			{ width: 360, height: 800 },
			{ width: 390, height: 844 },
			{ width: 1194, height: 834 }
		];
		// Each page's own content, so an error or empty page cannot pass on width alone.
		const pages = [
			{ path: '/', content: page.getByRole('heading', { name: 'What happened?' }) },
			{ path: '/contacts', content: page.getByRole('heading', { name: 'People' }) },
			{ path: '/gifts', content: page.getByTestId('gift-bought').first() },
			{
				path: '/contacts/demo-c-hans',
				content: page.getByRole('heading', { name: 'Hans Brunner' })
			},
			{ path: '/todos', content: page.getByRole('heading', { name: 'To-dos', level: 1 }) },
			{ path: '/circles', content: page.getByRole('heading', { name: 'Circles', level: 1 }) }
		];
		for (const size of sizes) {
			await page.setViewportSize(size);
			for (const { path, content } of pages) {
				await page.goto(path);
				await appReady(page);
				await expect(content).toBeVisible();
				await expectFitsWidth(page);
			}
		}
	});
});

test.describe('on a desktop', () => {
	test.use({ viewport: { width: 1440, height: 900 } });

	test.beforeEach(async ({ page }) => {
		await signIn(page);
	});

	test('with a mouse the buttons keep their drawn size', async ({ page }) => {
		await addPrivateNote(page, 'Mausa');
		const bar = page.getByTestId('top-bar');
		for (const control of [
			page.getByRole('main').getByRole('link', { name: 'Write a moment' }),
			bar.getByRole('link', { name: 'Add person' }),
			bar.getByRole('button', { name: 'Search' }),
			bar.getByTestId('veil-lock')
		]) {
			expect((await drawnSize(control)).height).toBeLessThan(MIN_HIT);
		}
		await page.goto('/gifts/stock?add');
		await appReady(page);
		const more = await drawnSize(page.getByRole('button', { name: 'One more' }));
		expect(more.width).toBeLessThan(MIN_HIT);
		expect(more.height).toBeLessThan(MIN_HIT);
	});

	test('the map starts at the comfortable default', async ({ page }) => {
		await page.goto('/graph?center=demo-c-hans');
		await expect(page.getByRole('application', { name: 'Relationship map' })).toBeVisible();
		await page.getByRole('button', { name: 'Filter' }).click();
		await expect(page.getByRole('menuitemradio', { name: 'Comfortable' })).toHaveAttribute(
			'aria-checked',
			'true'
		);
	});
});
