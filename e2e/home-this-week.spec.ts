import { expect, test, type Page } from './test';
import { addPerson, appReady, fillDate, openEverythingAhead, signIn } from './app';
import { seedHousehold } from './seed';
import { atPhoneLooks, expectFitsWidth, SCHEMES } from './width';

// Home's *This week* (docs/dev/design/screens/home.md). The specs share one database, so a case that counts rows narrows Home's loaded data to what it made itself.

const TODAY = '2050-06-15';
const PHONE = { width: 412, height: 915 };
const DESKTOP = { width: 1280, height: 800 };

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** Notes a to-do on the person page in view. */
async function addTodo(page: Page, title: string, dueOn: string): Promise<void> {
	const card = page.locator('#section-todos');
	await card.getByRole('button', { name: 'Add', exact: true }).click();
	const form = card.getByTestId('todo-form');
	await form.getByLabel('What is still to do?').fill(title);
	await form.getByRole('button', { name: 'By when?' }).click();
	await fillDate(form, 'By', dueOn);
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByTestId('todos').locator('li', { hasText: title })).toHaveCount(1);
}

interface DateShown {
	/** Whose page the row leads to. */
	contactId: string;
	name: string;
	daysUntil: number;
	date: string;
	giftIdeas?: number;
	readyGifts?: string[];
}

interface Narrowed {
	/** The to-dos kept, by title. */
	todos: readonly string[];
	/** The people whose dates are kept, by name. */
	people?: readonly string[];
	/** Birthdays made up from a real one, in place of every date. */
	dates?: readonly DateShown[];
	/** The outings kept, by title. */
	outings?: readonly string[];
	/** Puts Christmas three days ahead. */
	christmas?: boolean;
}

/** `__data.json` is devalue's flat array: an object's values are indexes into it. */
function narrow(body: string, to: Narrowed): string {
	const [first, ...rest] = body.split('\n');
	const answer = JSON.parse(first!) as { nodes: ({ data?: unknown[] } | null)[] };
	for (const node of answer.nodes) {
		const data = node?.data;
		const root = data?.[0] as Record<string, number> | undefined;
		if (!data || !root || !('upcoming' in root)) continue;
		const at = <T>(index: number) => data[index] as T;
		const add = (value: unknown) => data.push(value) - 1;
		const field = (entry: number, name: string) => at<Record<string, number>>(entry)[name]!;
		const keep = (holder: Record<string, number>, list: string, wanted: (i: number) => boolean) => {
			data[holder[list]!] = at<number[]>(holder[list]!).filter(wanted);
		};
		const week = at<Record<string, number>>(root.week!);
		// A short stream would load its next page on its own, in the middle of the case.
		root.morePages = add(false);
		keep(root, 'todos', (i) => to.todos.includes(at<string>(field(i, 'title'))));
		const titled = (i: number) =>
			(to.outings ?? []).includes(at<string>(field(field(i, 'plan'), 'title')));
		const plans = at<Record<string, number>>(root.plans!);
		keep(plans, 'asking', titled);
		keep(plans, 'coming', titled);
		keep(week, 'outings', titled);
		if (to.christmas) {
			week.christmas = add({
				date: add('2050-12-24'),
				daysUntil: add(3),
				people: add(2),
				ready: add(0),
				toBuy: add(1),
				nothing: add(1),
				firstWithNothing: add('Hilde')
			});
		}
		if (to.dates) {
			const template = at<Record<string, number>>(at<number[]>(week.dates!)[0]!);
			const made = to.dates.map((date) =>
				add({
					...template,
					contactId: add(date.contactId),
					dateId: add(null),
					avatarPhotoId: add(null),
					contactName: add(date.name),
					kind: add('birthday'),
					turning: add(null),
					daysUntil: add(date.daysUntil),
					date: add(date.date),
					giftIdeas: add(date.giftIdeas ?? 0),
					readyGifts: add((date.readyGifts ?? []).map(add))
				})
			);
			data[week.dates!] = made;
			data[root.upcoming!] = made;
		} else {
			const theirs = (i: number) => (to.people ?? []).includes(at<string>(field(i, 'contactName')));
			keep(week, 'dates', theirs);
			keep(root, 'upcoming', theirs);
		}
	}
	return [JSON.stringify(answer), ...rest].join('\n');
}

/** Home by a client-side visit, so its data is read through the narrowed route. */
async function openNarrowedHome(page: Page, to: Narrowed): Promise<void> {
	await page.route('**/__data.json*', async (route) => {
		if (new URL(route.request().url()).pathname !== '/__data.json') return route.continue();
		const response = await route.fetch();
		await route.fulfill({ response, body: narrow(await response.text(), to) });
	});
	await page.goto('/contacts');
	await appReady(page);
	await page.getByRole('link', { name: 'Home' }).filter({ visible: true }).first().click();
	await expect(page.getByRole('heading', { name: 'What happened?' })).toBeAttached();
}

/** The id of the person page in view. */
const contactIdOf = (page: Page) => new URL(page.url()).pathname.split('/').pop()!;

const week = (page: Page) => page.getByTestId('this-week');
const todoRows = (page: Page) => week(page).getByTestId('todo-band-row');

for (const [device, viewport] of [
	['a phone', PHONE],
	['a desktop', DESKTOP]
] as const) {
	test.describe(`on ${device}`, () => {
		test.use({ viewport });

		test.beforeEach(async ({ page }) => {
			await signIn(page);
		});

		test('a to-do due today stands in This week, ticks there and Undo brings it back', async ({
			page
		}) => {
			const letters = runLetters();
			await addPerson(page, 'Wochina', `Tickli${letters}`);
			const title = `Water the plants ${letters}`;
			await addTodo(page, title, TODAY);

			await openNarrowedHome(page, { todos: [title] });
			const row = todoRows(page).filter({ hasText: title });
			await expect(row).toContainText(`Wochina Tickli${letters}`);
			await expect(week(page).getByRole('heading', { name: 'This week 1' })).toBeVisible();

			await row.getByRole('checkbox', { name: `Done: ${title}` }).click();
			const toast = page.getByTestId('toast-undo').filter({ hasText: `Done: ${title}` });
			await expect(toast).toBeVisible();
			await expect(week(page)).toContainText('Nothing is due this week');
			await expect(row).toHaveCount(0);

			const undone = page.waitForResponse((response) => response.url().includes('untickTodo'));
			await toast.getByRole('button', { name: 'Undo' }).click();
			expect((await undone).ok()).toBe(true);
			// Read again from Stella, as the row shows open before the answer is in.
			await openNarrowedHome(page, { todos: [title] });
			await expect(row.getByRole('checkbox', { name: `Done: ${title}` })).not.toBeChecked();
		});

		test('Everything ahead opens the full To-dos and Coming up sections', async ({ page }) => {
			const letters = runLetters();
			await page.goto('/contacts/new');
			await appReady(page);
			await page.getByLabel('First name').fill('Wochina');
			await page.getByLabel('Last name').fill(`Vorausli${letters}`);
			await page.getByText('More — nickname, birthday').click();
			await fillDate(page.locator('form'), 'Birthday', '1990-06-17');
			await page.getByRole('button', { name: 'Add person' }).click();
			await expect(page.getByRole('heading', { name: `Wochina Vorausli${letters}` })).toBeVisible();
			await appReady(page);
			await addTodo(page, `Book the table ${letters}`, TODAY);

			await page.goto('/');
			await expect(week(page)).toBeVisible();
			await expect(page.getByTestId('todo-band')).toHaveCount(0);
			await expect(page.getByTestId('coming-up')).toHaveCount(0);

			await openEverythingAhead(page);
			await expect(
				page.getByTestId('todo-band').getByTestId('todo-band-row').first()
			).toBeVisible();
			await expect(page.getByTestId('coming-up').locator('li').first()).toBeVisible();

			await week(page).getByRole('button', { name: 'Everything ahead' }).click();
			await expect(page.getByTestId('coming-up')).toHaveCount(0);
		});

		test('with nothing due but a birthday ahead it says so and names it', async ({ page }) => {
			const letters = runLetters();
			await page.goto('/contacts/new');
			await appReady(page);
			await page.getByLabel('First name').fill('Wochina');
			await page.getByLabel('Last name').fill(`Ruhig${letters}`);
			await page.getByText('More — nickname, birthday').click();
			await fillDate(page.locator('form'), 'Birthday', '1990-06-17');
			await page.getByRole('button', { name: 'Add person' }).click();
			await expect(page.getByRole('heading', { name: `Wochina Ruhig${letters}` })).toBeVisible();

			const name = `Wochina Ruhig${letters}`;
			const contactId = contactIdOf(page);
			await openNarrowedHome(page, {
				todos: [],
				dates: [{ contactId, name, daysUntil: 20, date: '2050-07-05' }]
			});
			await expect(week(page)).toContainText('Nothing is due this week');
			await expect(week(page)).toContainText(new RegExp(`Next: ${name} .+, Tue,? 5 Jul`));
			await expect(
				week(page).getByRole('heading', { name: 'This week', exact: true })
			).toBeVisible();
		});
	});
}

test.describe('five due to-dos', () => {
	async function five(page: Page): Promise<string[]> {
		const letters = runLetters();
		await addPerson(page, 'Wochina', `Fuenfer${letters}`);
		const titles = [1, 2, 3, 4, 5].map((n) => `Errand ${n} ${letters}`);
		for (const title of titles) await addTodo(page, title, TODAY);
		return titles;
	}

	test.beforeEach(async ({ page }) => {
		await signIn(page);
	});

	test('show four rows and Show all 5 on a phone, which opens Everything ahead', async ({
		page
	}) => {
		await page.setViewportSize(PHONE);
		await openNarrowedHome(page, { todos: await five(page) });
		await expect(todoRows(page).filter({ visible: true })).toHaveCount(4);
		await week(page).getByRole('button', { name: 'Show all 5' }).click();
		await expect(page.getByTestId('todo-band')).toBeVisible();
		await expect(week(page).getByRole('button', { name: 'Everything ahead' })).toHaveAttribute(
			'aria-expanded',
			'true'
		);
	});

	test('all stand on a desktop', async ({ page }) => {
		await page.setViewportSize(DESKTOP);
		await openNarrowedHome(page, { todos: await five(page) });
		await expect(todoRows(page)).toHaveCount(5);
		await expect(week(page).getByRole('button', { name: /Show all/ })).toHaveCount(0);
	});
});

/** Signs a person with a birthday up, for the date rows made from it. */
async function addBirthday(page: Page, first: string, last: string): Promise<void> {
	await page.goto('/contacts/new');
	await appReady(page);
	await page.getByLabel('First name').fill(first);
	await page.getByLabel('Last name').fill(last);
	await page.getByText('More — nickname, birthday').click();
	await fillDate(page.locator('form'), 'Birthday', '1990-06-17');
	await page.getByRole('button', { name: 'Add person' }).click();
	await expect(page.getByRole('heading', { name: `${first} ${last}` })).toBeVisible();
}

test.describe('on the card', () => {
	test.beforeEach(async ({ page }) => {
		await signIn(page);
	});

	test('a date row says the gift state, marks a missing gift and leads to the person', async ({
		page
	}) => {
		await page.setViewportSize(PHONE);
		await addBirthday(page, 'Wochina', `Datum${runLetters()}`);
		const contactId = contactIdOf(page);
		await openNarrowedHome(page, {
			todos: [],
			dates: [
				{ contactId, name: 'Today Person', daysUntil: 0, date: TODAY },
				{ contactId, name: 'Ideas Person', daysUntil: 2, date: '2050-06-17', giftIdeas: 2 },
				{
					contactId,
					name: 'Ready Person',
					daysUntil: 10,
					date: '2050-06-25',
					readyGifts: ['Scarf', 'Teapot']
				}
			]
		});
		const row = (name: string) => week(page).getByRole('link', { name: new RegExp(name) });

		await expect(row('Today Person')).toContainText('Nothing yet');
		await expect(row('Today Person').getByText('No gift')).toHaveClass(/text-danger/);
		await expect(row('Today Person').getByText(/^Today Person/)).toHaveClass(/text-danger/);
		await expect(row('Ideas Person')).toContainText('2 ideas, nothing bought');
		await expect(row('Ideas Person').getByText('No gift')).toHaveClass(/bg-warning-soft/);
		await expect(row('Ready Person')).toContainText('Ready: Scarf, Teapot');
		await expect(row('Ready Person').getByText('No gift')).toHaveCount(0);

		await row('Ideas Person').click();
		await expect(page).toHaveURL((url) => url.pathname === `/contacts/${contactId}`);
	});

	test('every date due stands in it, past the five Coming up lists', async ({ page }) => {
		await page.setViewportSize(DESKTOP);
		const letters = runLetters();
		const names = [1, 2, 3, 4, 5, 6, 7].map((n) => `Sechs${n} Geburtstag${letters}`);
		const born = Object.fromEntries(names.map((name) => [name, '1990-06-18']));
		await seedHousehold(page, names, [], {}, [], [], [], born);

		await openNarrowedHome(page, { todos: [], people: names });
		await expect(week(page).getByRole('heading', { name: 'This week 7' })).toBeVisible();
		await expect(week(page).getByRole('button', { name: 'Show all 7' })).toBeVisible();
	});

	test('every outing of the week stands in it, and a passed one is answered there', async ({
		page
	}) => {
		await page.setViewportSize(DESKTOP);
		const letters = runLetters();
		const name = `Wochina Ausflug${letters}`;
		const on = (day: string) => ({ kind: 'on_date' as const, on: day });
		const passed = `Passed ${letters}`;
		const ahead = [1, 2, 3, 4].map((n) => `Outing ${n} ${letters}`);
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
				[name]: [
					{ title: passed, when: on('2050-06-13') },
					...ahead.map((title, i) => ({ title, when: on(`2050-06-${16 + i}`) }))
				]
			}
		);

		await openNarrowedHome(page, { todos: [], outings: [passed, ...ahead] });
		await expect(week(page).getByRole('heading', { name: 'This week 5' })).toBeVisible();
		for (const title of ahead) await expect(week(page)).toContainText(title);
		const ask = week(page).getByRole('group', { name: `Did “${passed}” happen?` });
		await ask.getByRole('button', { name: 'Keep without a date' }).click();
		await expect(week(page).getByRole('heading', { name: 'This week 4' })).toBeVisible();
		await expect(week(page)).not.toContainText(passed);
	});

	test('a to-do due later keeps the card and is named as next', async ({ page }) => {
		const letters = runLetters();
		await addPerson(page, 'Wochina', `Spaeter${letters}`);
		const title = `Renew the pass ${letters}`;
		await addTodo(page, title, '2050-06-25');

		await openNarrowedHome(page, { todos: [title] });
		await expect(week(page)).toContainText('Nothing is due this week');
		await expect(week(page)).toContainText(new RegExp(`Next: ${title}, Sat,? 25 Jun`));
		await openEverythingAhead(page);
		await expect(page.getByTestId('todo-band-all')).toHaveText('Show all 1');
	});

	test('an overdue to-do stands in the danger colour', async ({ page }) => {
		const letters = runLetters();
		await addPerson(page, 'Wochina', `Verzug${letters}`);
		const title = `Late errand ${letters}`;
		await addTodo(page, title, '2050-06-10');

		await openNarrowedHome(page, { todos: [title] });
		await expect(todoRows(page).getByText(title, { exact: true })).toHaveClass(/text-danger/);
	});

	test('a refused tick is said under the list', async ({ page }) => {
		const letters = runLetters();
		await addPerson(page, 'Wochina', `Nein${letters}`);
		const title = `Refused errand ${letters}`;
		await addTodo(page, title, TODAY);
		await page.route('**/api/commands', async (route) => {
			const sent = route.request().postDataJSON() as { commands: { id: string }[] };
			await route.fulfill({
				json: {
					answers: sent.commands.map(({ id }) => ({
						id,
						status: 'refused',
						reason: 'This to-do is no longer there.'
					}))
				}
			});
		});

		await openNarrowedHome(page, { todos: [title] });
		await todoRows(page)
			.getByRole('checkbox', { name: `Done: ${title}` })
			.click();
		await expect(week(page).getByText('This to-do is no longer there.')).toBeVisible();
	});

	test('a tick Stella cannot take yet stays struck and counted until it is sent', async ({
		page
	}) => {
		const letters = runLetters();
		await addPerson(page, 'Wochina', `Fern${letters}`);
		const title = `Kept errand ${letters}`;
		await addTodo(page, title, TODAY);
		await page.route('**/api/commands', (route) => route.abort());

		await openNarrowedHome(page, { todos: [title] });
		await todoRows(page)
			.getByRole('checkbox', { name: `Done: ${title}` })
			.click();
		await expect(todoRows(page)).toContainText('Not sent yet');
		await expect(todoRows(page).getByRole('checkbox', { name: `Done: ${title}` })).toBeChecked();
		await expect(week(page).getByRole('heading', { name: 'This week 1' })).toBeVisible();
	});

	test('today’s date stands above it', async ({ page }) => {
		const letters = runLetters();
		await addPerson(page, 'Wochina', `Heute${letters}`);
		const title = `Dated errand ${letters}`;
		await addTodo(page, title, TODAY);
		await page.goto('/');
		await expect(
			page.getByRole('complementary', { name: 'At a glance' }).getByText('Wednesday 15 June')
		).toBeVisible();
	});

	test('with only memories the card is left out', async ({ page }) => {
		await openNarrowedHome(page, { todos: [] });
		await expect(page.getByTestId('memory-band')).toBeVisible();
		await expect(week(page)).toHaveCount(0);
	});

	test('On this day is one line on a phone until it is tapped', async ({ page }) => {
		await page.setViewportSize(PHONE);
		await page.goto('/');
		await appReady(page);
		const toggle = page.getByTestId('memory-band-toggle');
		const entry = page.getByTestId('memory-band').getByRole('link').first();
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		await expect(entry).toBeHidden();
		await toggle.click();
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		await expect(entry).toBeVisible();
	});

	for (const [device, viewport, rows] of [
		['a phone', PHONE, 4],
		['a desktop', DESKTOP, 6]
	] as const) {
		test(`the page as the server sends it shows ${rows} rows on ${device}`, async ({
			page,
			browser
		}) => {
			const letters = runLetters();
			await addPerson(page, 'Wochina', `Server${letters}`);
			for (const n of [1, 2, 3, 4, 5, 6, 7])
				await addTodo(page, `Server errand ${n} ${letters}`, TODAY);
			const context = await browser.newContext({
				storageState: await page.context().storageState(),
				viewport,
				javaScriptEnabled: false
			});
			const plain = await context.newPage();
			await plain.goto('/');
			await expect(week(plain).locator('ul > li').filter({ visible: true })).toHaveCount(rows);
			await expect(week(plain).getByRole('button', { name: /^Show all \d+$/ })).toBeVisible();
			await context.close();
		});
	}
});

test('fits every width with Everything ahead open', async ({ page }, testInfo) => {
	await signIn(page);
	const letters = runLetters();
	await addPerson(page, 'Wochina', `Donaudampfschifffahrtsgesellschaft${letters}`);
	await addTodo(page, `Return the pneumatischepresslufthammerverleihquittung ${letters}`, TODAY);
	await page.goto('/');
	await openEverythingAhead(page);
	await expect(page.getByTestId('todo-band')).toBeVisible();

	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expect(week(page)).toBeVisible();
		if (width === 412) await page.screenshot({ path: testInfo.outputPath(`home-${scheme}.png`) });
	});
	for (const size of [
		{ width: 360, height: 800 },
		{ width: 390, height: 844 },
		{ width: 1194, height: 834 }
	]) {
		await page.setViewportSize(size);
		await expectFitsWidth(page);
		if (size.width === 1194)
			await page.screenshot({ path: testInfo.outputPath('home-desktop.png') });
	}
});

// From lg the fold stands on the page itself, so the hover needs the card's colour.
for (const scheme of SCHEMES) {
	test(`in the wide fold the Christmas row's hover shows, ${scheme}`, async ({ page }) => {
		await page.setViewportSize(DESKTOP);
		await page.emulateMedia({ colorScheme: scheme });
		await signIn(page);
		await openNarrowedHome(page, { todos: [], people: [], christmas: true });
		await openEverythingAhead(page);
		const row = page.getByTestId('ahead-christmas').getByRole('link');
		const colour = (el: Element) => getComputedStyle(el).backgroundColor;
		const behind = await page.locator('body').evaluate(colour);
		const card = await week(page).evaluate(colour);
		expect(card).not.toBe(behind);
		for (const size of [DESKTOP, { width: 1194, height: 834 }]) {
			await page.setViewportSize(size);
			await row.hover();
			await expect(row).toHaveCSS('background-color', card);
		}
		for (const size of [
			{ width: 360, height: 800 },
			{ width: 390, height: 844 },
			{ width: 1194, height: 834 }
		]) {
			await page.setViewportSize(size);
			await expectFitsWidth(page);
		}
	});
}
