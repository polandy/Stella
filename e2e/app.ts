import {
	expect,
	type Browser,
	type BrowserContext,
	type Locator,
	type Page
} from '@playwright/test';
import { DEMO_ADMIN_PASSWORD, DEMO_MEMBER_EMAIL } from '../src/lib/server/db/demo-constants';
import { isoToParts } from '../src/lib/dates/field';
import { UNDO_WINDOW_MS } from '../src/lib/undo/pending-removals';

// Several controls do nothing until the shell mounts, and the palette trigger is disabled until then, so waiting for it is the page saying it is ready.

/** Where an unauthenticated request lands, so `signIn` can tell it needs to sign in. */
const LOGIN_PATH = '/login';

/** One navigation with the stored session; when `setup` was filtered out, the SEED_DEMO one-click button signs in here. */
export async function signIn(page: Page): Promise<void> {
	await page.goto('/');
	if (new URL(page.url()).pathname === LOGIN_PATH) {
		await page.getByRole('button', { name: 'Sign in as demo user' }).click();
	}
	await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
	// A spec could start typing before the @-picker is wired up.
	await appReady(page);
}

/** A second browser signed in as the household's other member, Nina. */
export async function signInAsNina(browser: Browser): Promise<Page> {
	const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
	const page = await context.newPage();
	await page.goto('/login');
	await page.getByLabel('Email').fill(DEMO_MEMBER_EMAIL);
	await page.getByLabel('Password').fill(DEMO_ADMIN_PASSWORD);
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
	await appReady(page);
	return page;
}

/** Says, in Settings, that this is the person the signed-in member is; `releaseSelfClaim` takes it back. */
export async function sayIAm(page: Page, name: string): Promise<void> {
	await page.goto('/settings');
	await appReady(page);
	await pickPerson(page.getByLabel('Which of these people is you'), name);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByText('Saved.')).toBeVisible();
}

/** The search button is read shown or hidden (a phone's Home hides it); also waits out the welcome (docs/dev/05 §5.11.4), which would catch a wheel or raw mouse press. */
export async function appReady(page: Page): Promise<void> {
	await expect(
		page.getByTestId('top-bar').getByRole('button', { name: 'Search', includeHidden: true })
	).toBeEnabled();
	await expect(page.locator('#stella-welcome')).toHaveCount(0);
}

/** Returns once the worker controls the page. Its `clients.claim()` can pass by a page still navigating, so no event is waited for: a reload under the active worker is controlled from the start. */
export async function serviceWorkerControls(page: Page): Promise<void> {
	const controlled = () => page.evaluate(() => navigator.serviceWorker.controller !== null);
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
	});
	if (!(await controlled())) {
		await page.reload();
		await appReady(page);
	}
	expect(await controlled()).toBe(true);
}

/** Through the header lock: a member's own private text is blurred until asked for (docs/dev/02 §2.10.1). */
export async function showPrivate(page: Page): Promise<void> {
	await page
		.getByTestId('top-bar')
		.getByRole('button', { name: /^Show \d+ private entr/ })
		.click();
	await expect(page.getByTestId('veil-lock')).toContainText(/\d:\d\d/);
}

const COMMANDS = '**/api/commands';

/** Shuts the way to Stella for what the outbox sends, before anything is sent: a send already under way when a route is added gets through (docs/dev/08 §8.4.2). */
export const shutStella = (target: Page | BrowserContext): Promise<unknown> =>
	target.route(COMMANDS, (route) => route.abort());

/** The next sending of the outbox while Stella is shut; asked for before the step that sends. */
export const nextTurnedAway = (page: Page): Promise<unknown> =>
	page.waitForEvent('requestfailed', (request) => request.url().endsWith('/api/commands'));

/** Back online with Stella still shut, done once the send this sets off is turned away: one crossing a navigation gets through. */
export async function onlineWhileShut(page: Page): Promise<void> {
	const turnedAway = nextTurnedAway(page);
	await page.context().setOffline(false);
	await turnedAway;
}

/** Client-side on purpose: the layout flushes a deferred removal before navigating, while a `page.goto` fires it with `keepalive` and races it. */
export async function openPeople(page: Page): Promise<void> {
	await page.getByRole('link', { name: 'People' }).first().click();
	await expect(page.getByRole('heading', { name: 'People' })).toBeVisible();
}

/** Opens a person's page from the directory, through the app's own links. */
export async function openPerson(page: Page, name: RegExp): Promise<void> {
	await openPeople(page);
	await page.getByRole('link', { name }).first().click();
	await expect(page.locator('#section-relationships')).toBeVisible();
	await appReady(page);
}

/** A press before hydration is repeated, but only while the card still says it is not editing (docs/dev/05 §5.5). */
export async function editPeople(page: Page): Promise<void> {
	const toggle = page.getByTestId('relationships-edit');
	await expect(async () => {
		if ((await toggle.textContent())?.trim() === 'Edit') await toggle.click();
		await expect(toggle).toHaveText('Done', { timeout: 1000 });
	}).toPass();
}

/** Unfolds the People card, whose list and worked-out relatives fold to a handful (docs/dev/05 §5.5). */
export async function unfoldPeople(page: Page): Promise<void> {
	const card = page.locator('#section-relationships');
	await card.getByRole('button', { name: /^Show \d+ more$/ }).click();
	await expect(card.getByRole('button', { name: 'Show fewer' })).toBeVisible();
}

/** The live map is one *Enlarge map* away (docs/dev/05 §5.5); done once it shows and holds the cursor. */
export async function enlargeMap(page: Page): Promise<void> {
	const enlarge = page
		.getByTestId('person-map-preview')
		.getByRole('button', { name: 'Enlarge map' });
	// Disabled until the explorer's code has arrived: there is nothing to enlarge before.
	await expect(enlarge).toBeEnabled();
	await enlarge.click();
	await expect(
		page.getByTestId('person-map-enlarged').getByRole('button', { name: 'Shrink map' })
	).toBeFocused();
}

/** Chooses one of the People card's rarer actions from its ⋯ menu (docs/dev/05 §5.5). */
export async function fromPeopleMenu(page: Page, item: string): Promise<void> {
	const trigger = page
		.locator('#section-relationships')
		.getByRole('button', { name: 'More for these relationships' });
	const choice = page.getByRole('menuitem', { name: item });
	// A press before hydration opens nothing, so it is repeated while the menu is closed.
	await expect(async () => {
		if ((await trigger.getAttribute('aria-expanded')) !== 'true') await trigger.click();
		await expect(choice).toBeVisible({ timeout: 1000 });
	}).toPass();
	await choice.click();
}

/** Adds a person through the real form and lands on their page. */
export async function addPerson(page: Page, first: string, last: string): Promise<void> {
	await page.goto('/contacts/new');
	await page.getByLabel('First name').fill(first);
	await page.getByLabel('Last name').fill(last);
	await page.getByRole('button', { name: 'Add person' }).click();
	await expect(page.getByRole('heading', { name: `${first} ${last}` })).toBeVisible();
	await appReady(page);
}

/** An empty row waits behind the card's quiet button (docs/dev/05 §5.5), pressed when the row is missing. */
export async function identityRow(page: Page, row: Locator): Promise<Locator> {
	const addMore = page.getByTestId('identity-add-more');
	await expect(row.or(addMore).first()).toBeVisible();
	if ((await row.count()) === 0) await addMore.click();
	await expect(row).toBeVisible();
	return row;
}

/** An empty row waits behind the quiet button and arrives folded, so both are opened (docs/dev/05 §5.5). */
export async function profileRow(page: Page, title: string): Promise<Locator> {
	const row = await identityRow(page, page.locator(`section[data-row="${title}"]`));
	const toggle = row.getByRole('button', { name: new RegExp(`^${title}`) });
	if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
	await expect(toggle).toHaveAttribute('aria-expanded', 'true');
	return row;
}

/** A fact not on record waits behind the quiet button as a slot, pressed when missing (docs/dev/05 §5.5). */
export async function factEditor(
	page: Page,
	fact: 'dates' | 'address' | 'circles'
): Promise<Locator> {
	const opener = page.getByTestId('identity-facts').locator(`[data-edit="${fact}"]`).first();
	await identityRow(page, opener);
	await opener.click();
	const editor = page.locator(`[data-fact-editor="${fact}"]`);
	await expect(editor).toBeVisible();
	return editor;
}

/** Archive, merge and delete open a confirm step on the card; the caller presses its button (docs/dev/05 §5.5). */
export async function recordAction(page: Page, name: string): Promise<void> {
	await page.getByRole('button', { name: 'More actions' }).click();
	await page.getByRole('menuitem', { name, exact: true }).click();
}

/** Adds a tag through the section's own form and waits for it to be on the page. */
export async function addTag(page: Page, name: string): Promise<void> {
	const tags = await profileRow(page, 'Tags');
	await tags.getByRole('button', { name: 'Add' }).click();
	await tags.getByPlaceholder('Tag name').fill(name);
	await tags.getByRole('button', { name: 'Add', exact: true }).last().click();
	await expect(tags).toContainText(name);
}

/** Takes one choice in Home's filter dialog on a desktop, which closes over it. */
export async function chooseStreamFilter(page: Page, name: string): Promise<void> {
	await page.getByRole('button', { name: /^Filter the stream/ }).click();
	const dialog = page.getByRole('dialog', { name: 'Filter the stream' });
	await dialog.getByRole('link', { name, exact: true }).click();
	await expect(dialog).toBeHidden();
}

/** Types `@query` into the moment composer and picks the suggestion whose label matches. */
export async function mention(page: Page, query: string, label: RegExp): Promise<void> {
	await page.getByLabel('What happened?').pressSequentially(`@${query}`);
	await page.getByRole('option', { name: label }).click();
}

/** A first name alone needs a line to know them by (docs/dev/02 §2.2.3, §2.22.1), so one is given. */
export async function mentionNew(
	page: Page,
	name: string,
	description = 'Met at the market'
): Promise<void> {
	await page.getByLabel('What happened?').pressSequentially(`@${name}`);
	await page.getByRole('option', { name: new RegExp(`Create.*${name}`) }).click();
	const panel = page.getByTestId('composer-create');
	await panel.getByLabel('Description').fill(description);
	await panel.getByRole('button', { name: 'Add to the moment' }).click();
}

/** Holds an installed page clock, does `press`, closes the undo window and returns once the server answered `action`. */
export async function sendHeld(
	page: Page,
	action: string,
	press: () => Promise<void>
): Promise<void> {
	await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
	await press();
	await expect(page.getByTestId('toast-undo')).toBeVisible();
	const sent = page.waitForResponse(
		(response) => response.request().method() === 'POST' && response.url().includes(action)
	);
	await page.clock.runFor(UNDO_WINDOW_MS + 1);
	await sent;
	await page.clock.resume();
}

/** The field filters as you type, so it needs a query first. */
export async function pickPerson(field: Locator, name: string): Promise<void> {
	await field.click();
	await field.fill(name);
	// Among the people only: the add-new offer carries the query in its name.
	await field.page().getByTestId('person-search-listbox').getByRole('option', { name }).click();
	// Close a multi-select list so it cannot catch the next click; the key goes to the focused input, as re-resolving `field` can stall on a shifting chip.
	if (await field.page().getByTestId('person-search-panel').isVisible()) {
		await field.page().keyboard.press('Escape');
	}
}

/** A claim left behind changes the next spec's Settings and map; waits for the settled page so a hydrating `isVisible()` cannot skip it. */
export async function releaseSelfClaim(page: Page): Promise<void> {
	await page.goto('/settings');
	await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
	await expect(page.getByText('Which of these people is you')).toBeVisible();
	await appReady(page);
	const letGo = page.getByRole('button', { name: 'None of them is me' });
	if (await letGo.isVisible()) {
		await letGo.click();
		await expect(letGo).toBeHidden();
	}
}

/** Counted from the server's day so only one clock is in play (docs/dev/08 §8.4.2). Navigates away. */
export async function serverToday(page: Page): Promise<string> {
	await page.goto('/on-this-day');
	const today = await page.locator('input[type="hidden"][name="day"]').inputValue();
	expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
	return today!;
}

/** The ISO day `days` after `iso` (before it when negative). */
export function isoDaysAfter(iso: string, days: number): string {
	return new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The field is three segments in the reader's language; `--MM-DD` leaves the year blank. Hydration resets a month picked before it, so the fill is repeated until the field's state holds it. */
export async function fillDate(scope: Locator, groupName: string, iso: string): Promise<void> {
	const parts = isoToParts(iso);
	const group = scope.getByRole('group', { name: groupName });
	const month = group.getByLabel('Month', { exact: true });
	await expect(async () => {
		await month.selectOption(parts.month);
		await group.getByLabel('Day', { exact: true }).fill(parts.day);
		await group.getByLabel('Year', { exact: true }).fill(parts.year);
		// DateField renders the hidden input only when it has a name, and only from hydrated state.
		const posted = group.locator('input[type="hidden"]').first();
		if ((await posted.count()) > 0) await expect(posted).toHaveValue(iso, { timeout: 1000 });
		await expect(month).toHaveValue(parts.month, { timeout: 1000 });
	}).toPass();
}

/** Enters or changes the birthday on its line in an open dates editor, then waits for the line to read it. */
export async function enterBirthday(editor: Locator, iso: string): Promise<void> {
	const parts = isoToParts(iso);
	const line = editor.getByTestId('profile-birthday');
	const open = line.getByRole('button', { name: /^(Enter|Change birthday)$/ });
	await open.click();
	const form = editor.getByTestId('birthday-form');
	await form.getByLabel('Day', { exact: true }).fill(parts.day);
	await form.getByLabel('Month', { exact: true }).fill(parts.month);
	await form.getByLabel('Year, if known').fill(parts.year);
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(form).toHaveCount(0);
}

/** Picks an older day from the day pill's calendar, the year chosen beside the month. */
export async function pickDay(scope: Locator, iso: string): Promise<void> {
	const [year = '', month = '', day = ''] = iso.split('-');
	await scope.getByRole('button', { name: /^Day:/ }).click();
	await scope.getByRole('menuitem', { name: 'Another day…' }).click();
	const calendar = scope.getByRole('group', { name: 'Choose a day' });
	await calendar.getByLabel('Year').selectOption(year);
	const named = calendar.locator(`[data-day="${year}-${month}-${day}"]`);
	const shown = () =>
		calendar
			.locator('[data-day]')
			.first()
			.getAttribute('data-day')
			.then((first) => first?.slice(0, 7) ?? '');
	for (let from = await shown(); from !== `${year}-${month}`; from = await shown()) {
		const later = from < `${year}-${month}`;
		await calendar.getByRole('button', { name: later ? 'Next month' : 'Previous month' }).click();
	}
	await named.click();
	await expect(calendar).toHaveCount(0);
}

/** Home's full *To-dos* and *Coming up* sections stand under *Everything ahead*, closed at first. */
export async function openEverythingAhead(page: Page): Promise<void> {
	// A press before hydration opens nothing.
	await appReady(page);
	const button = page.getByTestId('this-week').getByRole('button', { name: 'Everything ahead' });
	if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
	await expect(button).toHaveAttribute('aria-expanded', 'true');
}

/** Records on the open person's page that they have died, with the day where one is given. */
export async function recordDeath(page: Page, day?: string): Promise<void> {
	await recordAction(page, 'Died …');
	const dates = page.locator('[data-fact-editor="dates"]');
	const form = dates.getByTestId('record-death');
	if (day) await fillDate(form, 'Day of death, if you know it', day);
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(dates.getByTestId('death')).toBeVisible();
}
