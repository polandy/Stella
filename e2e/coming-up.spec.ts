import { expect, test, type Page } from './test';
import { appReady, fillDate, signIn } from './app';
import { seedHousehold } from './seed';
import { atPhoneLooks, expectFitsWidth, SCHEMES } from './width';

// The page *Coming up* (docs/dev/design/screens/coming-up.md).

/** The sizes beside `atPhoneLooks`' own. */
const SIZES = [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
];

async function addTodo(page: Page, title: string, dueOn?: string): Promise<void> {
	const card = page.locator('#section-todos');
	await card.getByRole('button', { name: 'Add', exact: true }).click();
	const form = card.getByTestId('todo-form');
	await form.getByLabel('What is still to do?').fill(title);
	if (dueOn !== undefined) {
		await form.getByRole('button', { name: 'By when?' }).click();
		await fillDate(form, 'By', dueOn);
	}
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByTestId('todos').locator('li', { hasText: title })).toHaveCount(1);
}

async function chooseLanguage(page: Page, language: string, heading: string): Promise<void> {
	await page.goto('/settings');
	await page.getByRole('button', { name: language }).click();
	await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
}

async function expectFitsEverywhere(page: Page, title: string): Promise<void> {
	await page.goto('/coming');
	await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
	await atPhoneLooks(page, () => expectFitsWidth(page));
	for (const size of SIZES) {
		for (const colorScheme of SCHEMES) {
			await page.setViewportSize(size);
			await page.emulateMedia({ colorScheme });
			await expectFitsWidth(page);
		}
	}
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

for (const [device, viewport] of [
	['phone', { width: 412, height: 915 }],
	['desktop', { width: 1280, height: 800 }]
] as const) {
	test(`on a ${device}, what is ahead stands by time and can be answered`, async ({ page }) => {
		await page.setViewportSize(viewport);
		const name = `Coming${device}`;
		await page.goto('/contacts/new');
		await appReady(page);
		await page.getByLabel('First name').fill('Wanda');
		await page.getByLabel('Last name').fill(name);
		await page.getByText('More — nickname, birthday').click();
		await fillDate(page.locator('form'), 'Birthday', '1990-06-17');
		await page.getByRole('button', { name: 'Add person' }).click();
		await expect(page.getByRole('heading', { name: `Wanda ${name}` })).toBeVisible();
		await appReady(page);
		await addTodo(page, `Water the ferns ${device}`, '2050-06-15');
		await addTodo(page, `Sort the attic ${device}`);

		await page.goto('/');
		await appReady(page);
		await page.getByRole('link', { name: 'Coming up' }).click();
		await expect(page).toHaveURL('/coming');
		await expect(page.getByTestId('coming-count')).toBeVisible();
		await expect(page.getByTestId('coming-noDay')).toContainText(`Sort the attic ${device}`);

		const count = page.getByTestId('coming-count');
		const before = Number(await count.textContent());
		const today = page.getByTestId('coming-today');
		const tick = today.getByRole('checkbox', { name: `Done: Water the ferns ${device}` });
		await tick.check();
		await expect(tick).toBeChecked();
		await expect(count).toHaveText(String(before - 1));
		await page.getByTestId('toast-undo').getByRole('button', { name: 'Undo' }).click();
		await expect(tick).not.toBeChecked();
		await expect(count).toHaveText(String(before));

		const birthday = page.getByTestId('coming-week').locator('li', { hasText: `Wanda ${name}` });
		await expect(birthday).toContainText('in 2 days');
		await birthday.getByRole('button', { name: new RegExp(`Wanda ${name}`) }).click();
		await expect(birthday).toHaveCount(0);

		await expect(page.getByTestId('coming-month')).toContainText('Timo Brunner');

		await page.goto('/todos');
		await expect(page.getByRole('heading', { level: 1, name: /^To-dos/ })).toBeVisible();
	});
}

test('an outing stands by its day, a passed one asks and is answered there', async ({ page }) => {
	const name = 'Wanda Outing';
	const on = (day: string) => ({ kind: 'on_date' as const, on: day });
	const plans = [
		{ title: 'Ahead to the zoo', when: on('2050-06-17') },
		{ title: 'Gone to the lake', when: on('2050-06-13') }
	];
	await seedHousehold(page, [name], [], {}, [], [], [], {}, {}, {}, {}, { [name]: plans });
	await page.goto('/coming');
	await appReady(page);
	await expect(page.getByTestId('coming-week')).toContainText('Ahead to the zoo');
	const ask = page.getByTestId('coming-overdue').getByRole('group', { name: /Gone to the lake/ });
	await ask.getByRole('button', { name: 'Keep without a date' }).click();
	await expect(ask).toHaveCount(0);
	await expect(page).toHaveURL('/coming');
});

test('with nothing ahead it says so and offers two ways on', async ({ page }) => {
	await page.route('**/coming/__data.json*', async (route) => {
		const response = await route.fetch();
		const [first, ...rest] = (await response.text()).split('\n');
		const answer = JSON.parse(first!) as { nodes: ({ data?: unknown[] } | null)[] };
		for (const node of answer.nodes) {
			const data = node?.data;
			const root = data?.[0] as Record<string, number> | undefined;
			if (!data || !root || !('daysLeftInMonth' in root)) continue;
			const plans = data[root.plans!] as { asking: number; coming: number };
			for (const at of [root.todos!, root.upcoming!, plans.asking, plans.coming]) data[at] = [];
			data[root.christmas!] = null;
		}
		await route.fulfill({ response, body: [JSON.stringify(answer), ...rest].join('\n') });
	});
	await appReady(page);
	await page.getByRole('link', { name: 'Coming up' }).click();
	await expect(page.getByText('Nothing ahead yet')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Add a to-do' })).toHaveAttribute(
		'href',
		'/contacts'
	);
	await expect(page.getByRole('link', { name: 'Note a gift idea' })).toHaveAttribute(
		'href',
		'/gifts'
	);
});

test('Christmas near, it stands in the list with a way to the gifts', async ({ page }) => {
	await page.route('**/coming/__data.json*', async (route) => {
		const response = await route.fetch();
		const [first, ...rest] = (await response.text()).split('\n');
		const answer = JSON.parse(first!) as { nodes: ({ data?: unknown[] } | null)[] };
		for (const node of answer.nodes) {
			const data = node?.data;
			const root = data?.[0] as Record<string, number> | undefined;
			if (!data || !root || !('daysLeftInMonth' in root)) continue;
			const at = (value: unknown) => data.push(value) - 1;
			root.christmas = at({
				date: at('2050-12-24'),
				daysUntil: at(3),
				people: at(1),
				ready: at(0),
				toBuy: at(1),
				nothing: at(0)
			});
		}
		await route.fulfill({ response, body: [JSON.stringify(answer), ...rest].join('\n') });
	});
	await appReady(page);
	await page.getByRole('link', { name: 'Coming up' }).click();
	const row = page.getByTestId('coming-week').locator('a[href="/gifts?view=occasion"]');
	await expect(row).toContainText('0 of 1 gift ready · 1 still to buy');
	await expect(row).toContainText('1 to buy');
});

test('fits every width, light and dark, in English and German', async ({ page }) => {
	await expectFitsEverywhere(page, 'Coming up');
	await chooseLanguage(page, 'Deutsch', 'Einstellungen');
	try {
		await expectFitsEverywhere(page, 'Kommt bald');
	} finally {
		await chooseLanguage(page, 'English', 'Settings');
	}
});

const VIEWS = [
	{ path: '/coming', tab: 'All', deutsch: 'Alles' },
	{ path: '/gifts', tab: 'Gifts', deutsch: 'Geschenke' },
	{ path: '/todos', tab: 'To-dos', deutsch: 'Todos' },
	{ path: '/plans', tab: 'Outings', deutsch: 'Unternehmungen' }
];

const strip = (page: Page) => page.getByTestId('coming-views');

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await appReady(page);
}

async function expectChosen(page: Page, name: string): Promise<void> {
	await expect(strip(page)).toHaveAccessibleName('Coming up views');
	await expect(strip(page).getByRole('tab')).toHaveText(VIEWS.map((view) => view.tab));
	await expect(strip(page).getByRole('tab', { selected: true })).toHaveText(name);
	await expect(page.getByRole('tabpanel', { name, exact: true })).toBeVisible();
}

for (const [device, viewport] of [
	['a phone', { width: 412, height: 915 }],
	['a desktop', { width: 1280, height: 800 }]
] as const) {
	test.describe(`the tabs on ${device}`, () => {
		test.use({ viewport });

		test('Coming up shows four tabs with All chosen', async ({ page }) => {
			await open(page, '/coming');
			await expectChosen(page, 'All');
			const views = (await strip(page).boundingBox())!;
			const heading = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
			expect(views.y + views.height).toBeLessThanOrEqual(heading.y);
		});

		test('Gifts opens /gifts with Gifts chosen and the gift list’s own tabs below', async ({
			page
		}) => {
			await open(page, '/coming');
			await strip(page).getByRole('tab', { name: 'Gifts' }).click();
			await expect(page).toHaveURL('/gifts');
			await expectChosen(page, 'Gifts');
			const views = (await strip(page).boundingBox())!;
			const heading = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
			const own = (await page.getByRole('tablist', { name: 'View', exact: true }).boundingBox())!;
			expect(views.y + views.height).toBeLessThanOrEqual(heading.y);
			expect(heading.y + heading.height).toBeLessThanOrEqual(own.y);

			await open(page, '/gifts?view=occasion');
			await expectChosen(page, 'Gifts');
		});

		test('To-dos and Outings open their pages', async ({ page }) => {
			await open(page, '/coming');
			for (const [name, path, title] of [
				['To-dos', '/todos', /^To-dos/],
				['Outings', '/plans', /^Outings/],
				['All', '/coming', /^Coming up/]
			] as const) {
				await strip(page).getByRole('tab', { name }).click();
				await expect(page).toHaveURL(path);
				await expectChosen(page, name);
				await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
			}
		});

		test('the arrow keys move through the tabs', async ({ page }) => {
			await open(page, '/coming');
			await strip(page).getByRole('tab', { name: 'All' }).focus();
			for (const [key, path, name] of [
				['ArrowRight', '/gifts', 'Gifts'],
				['ArrowRight', '/todos', 'To-dos'],
				['ArrowRight', '/plans', 'Outings'],
				['ArrowRight', '/coming', 'All'],
				['ArrowLeft', '/plans', 'Outings']
			] as const) {
				await page.keyboard.press(key);
				await expect(page).toHaveURL(path);
				await expectChosen(page, name);
				await expect(strip(page).getByRole('tab', { name })).toBeFocused();
			}
		});
	});
}

test('the gift stock and several ideas at once have no strip', async ({ page }) => {
	for (const path of ['/gifts/stock', '/gifts/several']) {
		await open(page, path);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(strip(page)).toHaveCount(0);
	}
});

test.describe('the tabs on a touch screen', () => {
	test.use({ hasTouch: true });

	async function expectStripFits(page: Page, names: string[]): Promise<void> {
		await expect(strip(page).getByRole('tab')).toHaveText(names);
		for (const tab of await strip(page).getByRole('tab').all()) {
			const box = (await tab.boundingBox())!;
			expect(box.height).toBeGreaterThanOrEqual(44);
			expect(box.width).toBeGreaterThanOrEqual(24);
			// Whole, so none is cut off or waits behind a scroll inside the strip.
			await expect(tab).toBeInViewport({ ratio: 1 });
		}
		await expectFitsWidth(page);
	}

	test('no sideways scroll and every tab is 44 px high, in English', async ({ page }) => {
		for (const { path } of VIEWS) {
			await open(page, path);
			await atPhoneLooks(page, () =>
				expectStripFits(
					page,
					VIEWS.map((view) => view.tab)
				)
			);
		}
	});

	test('no sideways scroll and every tab is 44 px high, in German', async ({ page }) => {
		await chooseLanguage(page, 'Deutsch', 'Einstellungen');
		try {
			for (const { path } of VIEWS) {
				await page.goto(path);
				await expect(strip(page)).toHaveAccessibleName('Ansichten von Kommt bald');
				await atPhoneLooks(page, () =>
					expectStripFits(
						page,
						VIEWS.map((view) => view.deutsch)
					)
				);
			}
		} finally {
			await chooseLanguage(page, 'English', 'Settings');
		}
	});
});

for (const size of SIZES) {
	test(`the tabbed pages fit a ${size.width}px viewport`, async ({ page }) => {
		await page.setViewportSize(size);
		for (const { path, tab } of VIEWS) {
			await open(page, path);
			await expectChosen(page, tab);
			await expectFitsWidth(page);
		}
	});
}
