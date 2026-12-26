import { DEMO_ADMIN_PASSWORD, DEMO_MEMBER_EMAIL } from '../src/lib/server/db/demo-constants';
import { addPerson, appReady, mention, openPerson, signIn } from './app';
import { LINK, seedHousehold } from './seed';
import { expect, test, type BrowserContext, type Page } from './test';
import { atPhoneLooks, expectFitsWidth } from './width';

/** The phones and the tablet a page may not scroll sideways on. */
const SIZES = [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
];

// A kept entry open for editing (docs/dev/02 §2.18.1). Stella is shut at `/api/commands` only, so pages and links still work.

const COMMANDS = '**/api/commands';
const CHANGE_NOT_SAVED = 'Your change was not saved';

const shutStella = (context: BrowserContext) => context.route(COMMANDS, (route) => route.abort());

/** Opens the way again and joins a network, which is what sends. */
async function backInReach(context: BrowserContext): Promise<void> {
	await context.unroute(COMMANDS);
	await context.setOffline(true);
	await context.setOffline(false);
}

const keptNote = (page: Page) => page.getByTestId('kept-notes').locator('article');
const keptLog = (page: Page) => page.getByTestId('kept-logs').locator('article');
const noteField = (page: Page) => page.getByRole('textbox', { name: 'Note' });
const logTitle = (page: Page) => page.locator('input[name=title]');
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true });
const storedNote = (page: Page, text: string) =>
	page.locator('#section-notes').getByText(text, { exact: true });

async function keepNote(page: Page, text: string): Promise<void> {
	await page.getByRole('button', { name: 'Add note' }).click();
	await noteField(page).fill(text);
	await page.getByRole('button', { name: 'Add note' }).click();
	await expect(keptNote(page)).toContainText(text);
	await expect(keptNote(page)).toHaveAttribute('data-outbox-state', 'pending');
}

async function keepLog(page: Page, title: string): Promise<void> {
	await page.locator('#section-story').getByRole('button', { name: 'Log contact' }).click();
	await logTitle(page).fill(title);
	await page.getByRole('button', { name: 'Log interaction' }).click();
	await expect(keptLog(page)).toContainText(title);
	await expect(keptLog(page)).toHaveAttribute('data-outbox-state', 'pending');
}

test.describe('signed in', () => {
	test.beforeEach(async ({ page }) => {
		await signIn(page);
	});

	test('a second tab leaves the note alone that this one is editing, and the edit arrives', async ({
		page,
		context
	}) => {
		await addPerson(page, 'Zweita', 'Vogelsang');
		await shutStella(context);
		await keepNote(page, 'likes tea');
		await keptNote(page).getByRole('button', { name: 'Edit' }).click();
		await noteField(page).fill('likes coffee');

		await context.unroute(COMMANDS);
		const second = await context.newPage();
		await second.goto('/');
		await expect(second.getByTestId('outbox')).toContainText('Being edited');

		await save(page).click();
		await expect(storedNote(page, 'likes coffee')).toBeVisible();
		await expect(page.getByTestId('kept-notes')).toHaveCount(0);
		await expect(storedNote(page, 'likes tea')).toHaveCount(0);
	});

	test('closing the tab that was editing lets the note go in the tab still open', async ({
		page,
		context
	}) => {
		await addPerson(page, 'Schliessa', 'Vogelsang');
		await shutStella(context);
		await keepNote(page, 'left open in a closed tab');
		await keptNote(page).getByRole('button', { name: 'Edit' }).click();
		await expect(keptNote(page)).toHaveAttribute('data-outbox-state', 'held');

		const second = await context.newPage();
		await second.goto(page.url());
		await appReady(second);
		await expect(keptNote(second)).toHaveAttribute('data-outbox-state', 'held');
		await context.unroute(COMMANDS);
		await page.close();
		await expect(storedNote(second, 'left open in a closed tab')).toBeVisible();
	});

	test('a tab opened before the edit takes the note over too, once it has come back into view', async ({
		page,
		context
	}) => {
		await addPerson(page, 'Rueckka', 'Vogelsang');
		await shutStella(context);
		await keepNote(page, 'left open beside an older tab');
		const older = await context.newPage();
		await older.goto(page.url());
		await expect(keptNote(older)).toHaveAttribute('data-outbox-state', 'pending');

		await keptNote(page).getByRole('button', { name: 'Edit' }).click();
		await expect(keptNote(page)).toHaveAttribute('data-outbox-state', 'held');
		await older.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
		await expect(keptNote(older)).toHaveAttribute('data-outbox-state', 'held');
		await context.unroute(COMMANDS);
		await page.close();
		await expect(storedNote(older, 'left open beside an older tab')).toBeVisible();
	});

	test('a starting tab sends nothing before it knows the other tabs, and then once', async ({
		page,
		context
	}) => {
		await addPerson(page, 'Starta', 'Vogelsang');
		await shutStella(context);
		await keepNote(page, 'sent once at the start');

		// The answer about the open tabs waits until the test asks for it.
		await context.addInitScript(() => {
			const query = LockManager.prototype.query;
			const asked = new Promise<void>((resolve) =>
				window.addEventListener('test:answer-tabs', () => resolve(), { once: true })
			);
			LockManager.prototype.query = async function () {
				await asked;
				return query.call(this);
			};
		});
		await context.unroute(COMMANDS);
		let sent = 0;
		await context.route(COMMANDS, (route) => {
			sent++;
			return route.continue();
		});
		await page.reload();
		await appReady(page);
		expect(sent).toBe(0);
		await page.evaluate(() => window.dispatchEvent(new Event('test:answer-tabs')));
		await expect(storedNote(page, 'sent once at the start')).toBeVisible();
		await expect(page.getByTestId('kept-notes')).toHaveCount(0);
		expect(sent).toBe(1);
	});

	test.describe('in a browser that cannot tell its open tabs', () => {
		test.beforeEach(async ({ context, page }) => {
			await context.addInitScript(() =>
				Object.defineProperty(Navigator.prototype, 'locks', { value: undefined })
			);
			await page.reload();
			await appReady(page);
		});

		test('an edit to a note already sent keeps its text and says so', async ({ page, context }) => {
			await addPerson(page, 'Notina', 'Vogelsang');
			await shutStella(context);
			await keepNote(page, 'moved to Bern');
			await keptNote(page).getByRole('button', { name: 'Edit' }).click();
			await noteField(page).fill('moved to Basel');

			await context.unroute(COMMANDS);
			const second = await context.newPage();
			await second.goto(page.url());
			await expect(storedNote(second, 'moved to Bern')).toBeVisible();

			await save(page).click();
			const notes = page.locator('#section-notes');
			await expect(notes.getByRole('alert')).toContainText(CHANGE_NOT_SAVED);
			await expect(noteField(page)).toHaveValue('moved to Basel');
			await atPhoneLooks(page, async () => {
				await expect(notes.getByRole('alert')).toBeVisible();
				await expectFitsWidth(page);
			});
			for (const size of SIZES) {
				await page.setViewportSize(size);
				await expectFitsWidth(page);
			}

			// What it offers: the text goes in as a note of its own.
			await notes.locator('form').getByRole('button', { name: 'Add note' }).click();
			await expect(storedNote(page, 'moved to Basel')).toBeVisible();
			await expect(notes.getByRole('alert')).toHaveCount(0);
			await expect(noteField(page)).toHaveCount(0);
		});

		test('an edit to a call already sent keeps its text and says so, until it is cancelled', async ({
			page,
			context
		}) => {
			await addPerson(page, 'Calla', 'Vogelsang');
			await shutStella(context);
			await keepLog(page, 'about the move');
			await keptLog(page).getByRole('button', { name: 'Edit' }).click();
			await logTitle(page).fill('about the wedding');

			await context.unroute(COMMANDS);
			const second = await context.newPage();
			await second.goto(page.url());
			await expect(
				second.locator('[data-story-item]', { hasText: 'about the move' })
			).toBeVisible();

			await save(page).click();
			const story = page.locator('#section-story');
			await expect(story.getByRole('alert')).toContainText(CHANGE_NOT_SAVED);
			await expect(logTitle(page)).toHaveValue('about the wedding');

			await story.getByRole('button', { name: 'Cancel' }).click();
			await expect(logTitle(page)).toHaveCount(0);
			await expect(story.getByRole('alert')).toHaveCount(0);
		});
	});

	for (const [where, givenName] of [
		['Home', 'Linka'],
		['another person’s page', 'Linkb']
	] as const) {
		test(`a note and a call left open for editing by a link to ${where} still arrive`, async ({
			page,
			context
		}) => {
			// A pair per repeat, so `--repeat-each` finds only its own.
			const run = 'abcdefghijklmnopqrstuvwxyz'[test.info().repeatEachIndex % 26];
			const name = `${givenName}${run} Vogelsang`;
			const friend = `${givenName}${run} Amsel`;
			await seedHousehold(page, [name, friend], [{ from: name, to: friend, type: LINK.friendOf }]);
			await openPerson(page, new RegExp(name));
			const person = page.url();
			await shutStella(context);
			await keepNote(page, 'a note left open');
			await keepLog(page, 'a call left open');
			await keptNote(page).getByRole('button', { name: 'Edit' }).click();
			await keptLog(page).getByRole('button', { name: 'Edit' }).click();
			await expect(keptNote(page)).toHaveAttribute('data-outbox-state', 'held');
			await expect(keptLog(page)).toHaveAttribute('data-outbox-state', 'held');

			const link =
				where === 'Home'
					? page.getByRole('link', { name: 'Home' }).first()
					: page.locator('#section-relationships').getByRole('link', { name: friend, exact: true });
			await link.click();
			const arrived = where === 'Home' ? 'What happened?' : friend;
			await expect(page.getByRole('heading', { name: arrived }).first()).toBeVisible();
			await expect(noteField(page)).toHaveCount(0);
			await expect(logTitle(page)).toHaveCount(0);

			// Same document throughout: opening Stella again would let go of the items by itself.
			const sent = page.waitForResponse((response) => response.url().endsWith('/api/commands'));
			await backInReach(context);
			const { answers } = (await (await sent).json()) as { answers: { status: string }[] };
			expect(answers.map((answer) => answer.status)).toEqual(['applied', 'applied']);
			await page.goto(person);
			await expect(storedNote(page, 'a note left open')).toBeVisible();
			await expect(
				page.locator('[data-story-item]', { hasText: 'a call left open' })
			).toBeVisible();
		});
	}

	test('a moment left open for editing on Home is let go, and arrives', async ({
		page,
		context
	}) => {
		const text = `left open on Home, run ${test.info().repeatEachIndex}`;
		await shutStella(context);
		await mention(page, 'Lena', /Lena Brunner/);
		await page.getByLabel('What happened?').pressSequentially(text);
		await page.getByRole('button', { name: /^Save/ }).click();
		const kept = page.getByTestId('outbox').locator('article');
		await kept.getByRole('button', { name: 'Edit' }).click();
		await expect(kept).toHaveAttribute('data-outbox-state', 'held');

		await page.getByRole('link', { name: 'People' }).first().click();
		await expect(page.getByRole('heading', { name: 'People' })).toBeVisible();
		await page.getByRole('link', { name: 'Home' }).first().click();
		await expect(kept).toHaveAttribute('data-outbox-state', 'pending');
		await expect(kept.getByRole('button', { name: 'Edit' })).toBeVisible();

		await backInReach(context);
		await expect(page.getByTestId('stream').getByText(text)).toBeVisible();
	});

	test('a moment left open for editing on its person’s page is let go, and arrives', async ({
		page,
		context
	}) => {
		await addPerson(page, 'Momenta', 'Vogelsang');
		const text = `left open on her page, run ${test.info().repeatEachIndex}`;
		await shutStella(context);
		await page
			.getByTestId('identity-actions')
			.getByRole('link', { name: 'Write a moment' })
			.click();
		const composer = page.getByTestId('story-composer');
		await composer.locator('[data-moment-body]').fill(text);
		await composer.getByRole('button', { name: /^Save/ }).click();
		const onPerson = page.getByTestId('kept-moments').locator('article');
		await onPerson.getByRole('button', { name: 'Edit' }).click();
		await expect(onPerson).toHaveAttribute('data-outbox-state', 'held');

		await page.getByRole('link', { name: 'Home' }).first().click();
		const onHome = page.getByTestId('outbox').locator('article');
		await expect(onHome).toHaveAttribute('data-outbox-state', 'pending');
		await backInReach(context);
		await expect(page.getByTestId('stream').getByText(text)).toBeVisible();
	});
});

test.describe('on a shared browser', () => {
	// Its own session: signing the first member out must not end the stored one.
	test.use({ storageState: { cookies: [], origins: [] } });

	test('a tab left open does not send its member’s note once somebody else is signed in', async ({
		page,
		context
	}) => {
		const secret = `only for the one who wrote it ${test.info().repeatEachIndex}`;
		await signIn(page);
		await openPerson(page, /Lena Brunner/);
		await shutStella(context);
		await keepNote(page, secret);

		await context.clearCookies();
		const second = await context.newPage();
		await second.goto('/login');
		await second.getByLabel('Email').fill(DEMO_MEMBER_EMAIL);
		await second.getByLabel('Password').fill(DEMO_ADMIN_PASSWORD);
		await second.getByRole('button', { name: 'Sign in', exact: true }).click();
		await expect(second.getByRole('heading', { name: 'What happened?' })).toBeVisible();

		const turnedAway = page.waitForResponse((response) => response.url().endsWith('/api/commands'));
		await backInReach(context);
		expect((await turnedAway).status()).toBe(409);
		await expect(keptNote(page)).toHaveAttribute('data-outbox-state', 'pending');
		await expect(keptNote(page)).toContainText(secret);
		await openPerson(second, /Lena Brunner/);
		await expect(second.locator('#section-notes')).toBeVisible();
		await expect(second.getByText(secret)).toHaveCount(0);
	});
});
