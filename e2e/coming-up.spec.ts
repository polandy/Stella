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
			data[root.christmas!] = {
				date: at('2050-12-24'),
				daysUntil: at(3),
				people: at(1),
				ready: at(0),
				toBuy: at(0),
				nothing: at(1),
				firstWithNothing: at('Cleo')
			};
		}
		await route.fulfill({ response, body: [JSON.stringify(answer), ...rest].join('\n') });
	});
	await appReady(page);
	await page.getByRole('link', { name: 'Coming up' }).click();
	await expect(
		page.getByTestId('coming-week').locator('a[href="/gifts?view=occasion"]')
	).toBeVisible();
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
