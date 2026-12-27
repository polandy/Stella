import { expect, test, type Page } from './test';
import { addPerson, appReady, factEditor, fillDate, signIn } from './app';
import { personIdOf, seedHousehold } from './seed';
import { atPhoneLooks, expectFitsWidth } from './width';

// *Next with …* on the person page (docs/dev/design/screens/person.md); the clock stands at 2050-06-15, so every day below is fixed.

const TODAY = '2050-06-15';
const PHONE = { width: 412, height: 915 };
const DESKTOP = { width: 1280, height: 800 };

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

const block = (page: Page) => page.getByTestId('next-with');
const todoCard = (page: Page) => page.locator('#section-todos');

const cardOrder = (page: Page) =>
	page.locator('section[id^="section-"]').evaluateAll((sections) => sections.map((s) => s.id));

async function addTodo(page: Page, title: string, dueOn: string): Promise<void> {
	const card = todoCard(page);
	await card.getByRole('button', { name: 'Add', exact: true }).click();
	const form = card.getByTestId('todo-form');
	await form.getByLabel('What is still to do?').fill(title);
	await form.getByRole('button', { name: 'By when?' }).click();
	await fillDate(form, 'By', dueOn);
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByTestId('todos').locator('li', { hasText: title })).toHaveCount(1);
}

async function addDate(page: Page, iso: string, name: string): Promise<void> {
	const editor = await factEditor(page, 'dates');
	const add = editor.getByRole('button', { name: 'Add a date', exact: true });
	const kind = editor.getByLabel('Kind');
	// On a person without dates the editor opens on the form.
	await expect(add.or(kind).first()).toBeVisible();
	if (!(await kind.isVisible())) await add.click();
	await kind.selectOption({ label: 'Custom' });
	await editor.getByLabel('Name (for custom)').fill(name);
	await fillDate(editor, 'Day', iso);
	await editor.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(editor.getByRole('button', { name: `Remove ${name}` })).toBeVisible();
	await editor.getByRole('button', { name: 'Done' }).click();
}

async function addOuting(page: Page, title: string, iso: string): Promise<void> {
	const card = page.locator('#section-plans');
	await card.getByRole('button', { name: 'Idea', exact: true }).click();
	const form = card.getByTestId('plan-form');
	await form.getByLabel('What do you want to do?').fill(title);
	const picker = form.getByTestId('when-picker');
	await picker.getByText('On a day', { exact: true }).click();
	await fillDate(picker, 'Day', iso);
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(form).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

for (const [device, size] of [
	['phone', PHONE],
	['desktop', DESKTOP]
] as const) {
	test(`a to-do due today stands under the identity card and ticks there (${device})`, async ({
		page
	}) => {
		await page.setViewportSize(size);
		const letters = runLetters();
		const quiet = `Quietina Nothing${letters}`;
		await addPerson(page, 'Quietina', `Nothing${letters}`);
		await expect(block(page)).toHaveCount(0);
		const quietOrder = await cardOrder(page);

		await addPerson(page, 'Nextia', `Ahead${letters}`);
		const title = `Bring the drill ${letters}`;
		await addTodo(page, title, TODAY);

		await expect(block(page).getByRole('heading', { name: 'Next with Nextia' })).toBeVisible();
		await expect(block(page).getByRole('listitem')).toContainText([title]);
		await expect(block(page).getByTestId('next-todo-due')).toHaveText('today');
		expect(await cardOrder(page), `the cards stand as on ${quiet}`).toEqual(quietOrder);
		const identity = (await page.getByTestId('identity-card').boundingBox())!;
		const ahead = (await block(page).boundingBox())!;
		const people = (await page.locator('#section-relationships').boundingBox())!;
		expect(ahead.y).toBeGreaterThanOrEqual(identity.y + identity.height);
		expect(ahead.y + ahead.height).toBeLessThanOrEqual(people.y);

		await block(page)
			.getByRole('checkbox', { name: `Done: ${title}` })
			.check();
		const toast = page.getByTestId('toast-undo').filter({ hasText: 'Done:' });
		await expect(toast).toContainText(`Done: ${title}`);
		await expect(block(page).getByRole('checkbox', { name: `Done: ${title}` })).toBeChecked();
		await expect(block(page).getByText(title, { exact: true })).toHaveCSS(
			'text-decoration-line',
			'line-through'
		);
		await toast.getByRole('button', { name: 'Undo' }).click();
		await expect(block(page).getByRole('checkbox', { name: `Done: ${title}` })).not.toBeChecked();
	});
}

test('a passed outing that asks carries its chip in the block', async ({ page }) => {
	const letters = runLetters();
	const name = `Askia Ahead${letters}`;
	const zoo = `Zoo ${letters}`;
	// The form refuses a past day, so the passed outing is seeded.
	await seedHousehold(
		page,
		[name],
		[],
		{},
		[],
		[],
		[],
		{},
		{},
		{},
		{},
		{
			[name]: [{ title: zoo, when: { kind: 'on_date', on: '2050-06-13' } }]
		}
	);
	await page.goto(`/contacts/${await personIdOf(name)}`);

	const row = block(page).getByRole('listitem').filter({ hasText: zoo });
	await expect(row.getByTestId('when-chip')).toHaveAttribute('data-state', 'passed');
	await expect(row.getByRole('link')).toHaveAttribute('href', /#section-plans$/);
});

test('a refused tick says so in the block', async ({ page }) => {
	const letters = runLetters();
	await addPerson(page, 'Refusia', `Ahead${letters}`);
	const title = `Call the plumber ${letters}`;
	await addTodo(page, title, TODAY);
	await appReady(page);
	await page.route('**/api/commands', async (route) => {
		const sent = route.request().postDataJSON() as { commands: { id: string }[] };
		await route.fulfill({
			json: {
				answers: sent.commands.map(({ id }) => ({
					id,
					status: 'refused',
					reason: 'That was refused.'
				}))
			}
		});
	});
	const tick = block(page).getByRole('checkbox', { name: `Done: ${title}` });
	await tick.click();
	await expect(block(page)).toContainText('That was refused.');
	await expect(todoCard(page)).toContainText('That was refused.');
	await expect(tick).not.toBeChecked();
});

test('dates, outings and what does not fit, at every width in both languages', async ({ page }) => {
	const letters = runLetters();
	await addPerson(page, 'Fuller', `Ahead${letters}`);
	const late = `Return the very long borrowed ladder ${letters}`;
	await addTodo(page, late, '2050-06-13');
	// 61 days ahead: too far to be next.
	await addDate(page, '2000-08-15', 'Far anniversary');
	await addDate(page, '2000-06-20', 'Name day');
	const zoo = `Zoo ${letters}`;
	await addOuting(page, zoo, '2050-06-28');

	const rows = block(page).getByRole('listitem');
	await expect(rows).toHaveCount(3);
	await expect(rows.nth(0)).toContainText(late);
	await expect(rows.nth(0)).toContainText('was due Mon, 13 Jun');
	await expect(rows.nth(1)).toContainText('Name day');
	await expect(rows.nth(1)).toContainText('in 5 days');
	await expect(rows.nth(1)).toContainText('Nothing yet');
	await expect(rows.nth(1).getByRole('link')).toHaveAttribute('href', /#section-gifts$/);
	await expect(rows.nth(2)).toContainText(zoo);
	await expect(rows.nth(2).getByRole('link')).toHaveAttribute('href', /#section-plans$/);
	await expect(block(page)).not.toContainText('Far anniversary');

	await addTodo(page, `Fourth ${letters}`, '2050-07-01');
	await addTodo(page, `Fifth ${letters}`, '2050-07-02');
	await expect(rows).toHaveCount(4);
	await expect(block(page)).toContainText('and 1 more further down');

	await appReady(page);
	const path = new URL(page.url()).pathname;
	await atPhoneLooks(page, async () => expectFitsWidth(page));

	await page.goto('/settings');
	await page.getByRole('button', { name: 'Deutsch' }).click();
	await expect(page.getByRole('heading', { name: 'Einstellungen', exact: true })).toBeVisible();
	try {
		await page.goto(path);
		await expect(
			block(page).getByRole('heading', { name: 'Als Nächstes mit Fuller' })
		).toBeVisible();
		await expect(block(page)).toContainText('und 1 weitere weiter unten');
		await atPhoneLooks(page, async () => expectFitsWidth(page));
	} finally {
		await page.goto('/settings');
		await page.getByRole('button', { name: 'English' }).click();
		await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
	}
});
