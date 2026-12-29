import { DEMO_ADMIN_PASSWORD, DEMO_MEMBER_EMAIL } from '../src/lib/server/db/demo-constants';
import {
	addPerson,
	appReady,
	mention,
	nextTurnedAway,
	openPerson,
	shutStella,
	signIn
} from './app';
import { LINK, seedHousehold } from './seed';
import { expect, test, type BrowserContext, type Locator, type Page } from './test';
import { atPhoneLooks, expectFitsWidth, FITTED_SIZES } from './width';

// A kept entry open for editing (docs/dev/02 §2.18.1). Stella is shut at `/api/commands` only, so pages and links still work.

const COMMANDS = '**/api/commands';
const CHANGE_NOT_SAVED = 'Your change was not saved';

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
/** A note Stella has: the kept ones stand in the same section. */
const storedNote = (page: Page, text: string) =>
	page
		.locator('#section-notes ul:not([data-testid="kept-notes"])')
		.getByText(text, { exact: true });

async function keepNote(page: Page, text: string): Promise<void> {
	await page.getByRole('button', { name: 'Add note' }).click();
	await noteField(page).fill(text);
	await page.getByRole('button', { name: 'Add note' }).click();
	await expect(keptNote(page).filter({ hasText: text })).toHaveAttribute(
		'data-outbox-state',
		'pending'
	);
}

async function keepLog(page: Page, title: string): Promise<void> {
	await page.locator('#section-story').getByRole('button', { name: 'Log contact' }).click();
	await logTitle(page).fill(title);
	await page.getByRole('button', { name: 'Log interaction' }).click();
	await expect(keptLog(page).filter({ hasText: title })).toHaveAttribute(
		'data-outbox-state',
		'pending'
	);
}

/** The two forms of a person's page that reopen on a kept entry. */
const FORMS = [
	{
		kind: 'note',
		suffix: 'a',
		keep: keepNote,
		kept: keptNote,
		field: noteField,
		section: '#section-notes',
		add: 'Add note',
		stored: storedNote
	},
	{
		kind: 'call',
		suffix: 'b',
		keep: keepLog,
		kept: keptLog,
		field: logTitle,
		section: '#section-story',
		add: 'Log contact',
		stored: (page: Page, title: string) => page.locator('[data-story-item]', { hasText: title })
	}
] as const;

/** Tap *Edit* on `first`, then on `second`: only the second is open, and the first can be edited again. */
async function editOneAfterTheOther(kept: Locator, first: string, second: string): Promise<void> {
	const one = kept.filter({ hasText: first });
	const other = kept.filter({ hasText: second });
	await one.getByRole('button', { name: 'Edit' }).click();
	await expect(one).toHaveAttribute('data-outbox-state', 'held');
	await other.getByRole('button', { name: 'Edit' }).click();
	await expect(other).toHaveAttribute('data-outbox-state', 'held');
	await expect(one).toHaveAttribute('data-outbox-state', 'pending');
	await expect(one.getByRole('button', { name: 'Edit' })).toBeVisible();
}

/** Keeps the device's list busy, so a save stays in flight until the returned function is called. */
async function holdUpSaves(page: Page): Promise<() => Promise<void>> {
	await page.evaluate(
		() =>
			new Promise<void>((resolve, reject) => {
				let busy = true;
				window.addEventListener('test:let-saves-go', () => (busy = false), { once: true });
				const opening = indexedDB.open('stella-outbox');
				opening.onerror = () => reject(opening.error);
				opening.onsuccess = () => {
					const store = opening.result.transaction('outbox', 'readwrite').objectStore('outbox');
					// A transaction lives as long as it is asked something.
					const ask = () => {
						store.count().onsuccess = () => {
							resolve();
							if (busy) ask();
							else opening.result.close();
						};
					};
					ask();
				};
			})
	);
	return () => page.evaluate(() => void window.dispatchEvent(new Event('test:let-saves-go')));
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
			for (const size of FITTED_SIZES) {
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

		test('a note a second tab let go stays open when it is reopened on itself', async ({
			page,
			context
		}) => {
			await addPerson(page, 'Selbsta', 'Vogelsang');
			await shutStella(context);
			await keepNote(page, 'as first kept');
			await keptNote(page).getByRole('button', { name: 'Edit' }).click();
			await expect(keptNote(page)).toHaveAttribute('data-outbox-state', 'held');
			const second = await context.newPage();
			await second.goto(page.url());
			await expect(keptNote(second)).toHaveAttribute('data-outbox-state', 'pending');
			await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

			await keptNote(page).getByRole('button', { name: 'Edit' }).click();
			await expect(keptNote(page)).toHaveAttribute('data-outbox-state', 'held');
			await noteField(page).fill('as changed');
			await save(page).click();
			await expect(noteField(page)).toHaveCount(0);
			await expect(page.locator('#section-notes').getByRole('alert')).toHaveCount(0);
			await expect(keptNote(page)).toContainText('as changed');
		});

		for (const { kind, suffix, keep, kept, field, section } of FORMS) {
			test(`editing another kept ${kind} takes the word of an unsaved change away`, async ({
				page,
				context
			}) => {
				await addPerson(page, `Wechsel${suffix}`, 'Vogelsang');
				await shutStella(context);
				await keep(page, 'first version');
				await kept(page).getByRole('button', { name: 'Edit' }).click();
				await field(page).fill('changed version');

				await context.unroute(COMMANDS);
				const second = await context.newPage();
				await second.goto(page.url());
				await expect(second.locator(section).getByText('first version')).toBeVisible();
				await expect(kept(second)).toHaveCount(0);
				await save(page).click();
				const alert = page.locator(section).getByRole('alert');
				await expect(alert).toContainText(CHANGE_NOT_SAVED);

				await shutStella(context);
				await keep(second, 'kept in the other tab');
				await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
				await kept(page)
					.filter({ hasText: 'kept in the other tab' })
					.getByRole('button', { name: 'Edit' })
					.click();
				await expect(field(page)).toHaveValue('kept in the other tab');
				await expect(alert).toHaveCount(0);
			});
		}
	});

	for (const { kind, suffix, keep, kept, field, section, add, stored } of FORMS) {
		test(`opening a second kept ${kind} for editing lets the first one go, and both arrive`, async ({
			page,
			context
		}) => {
			await addPerson(page, `Doppel${suffix}`, 'Vogelsang');
			const person = page.url();
			await shutStella(context);
			await keep(page, 'the first one');
			await keep(page, 'the second one');
			await editOneAfterTheOther(kept(page), 'the first one', 'the second one');
			await expect(field(page)).toHaveValue('the second one');

			await page.getByRole('link', { name: 'Home' }).first().click();
			await expect(page.getByRole('heading', { name: 'What happened?' }).first()).toBeVisible();
			const sent = page.waitForResponse((response) => response.url().endsWith('/api/commands'));
			await backInReach(context);
			const { answers } = (await (await sent).json()) as { answers: { status: string }[] };
			expect(answers.map((answer) => answer.status)).toEqual(['applied', 'applied']);
			await page.goto(person);
			await expect(stored(page, 'the first one')).toBeVisible();
			await expect(stored(page, 'the second one')).toBeVisible();
		});

		test(`a ${kind} cancelled while its change is being saved leaves the next one alone`, async ({
			page,
			context
		}) => {
			await addPerson(page, `Abbruch${suffix}`, 'Vogelsang');
			await shutStella(context);
			await keep(page, 'as first kept');
			await kept(page).getByRole('button', { name: 'Edit' }).click();
			await field(page).fill('as changed');

			const letSavesGo = await holdUpSaves(page);
			await save(page).click();
			const card = page.locator(section);
			await card.getByRole('button', { name: 'Cancel' }).click();
			await expect(field(page)).toHaveCount(0);
			await card.getByRole('button', { name: add }).click();
			await field(page).fill('something new');
			await expect(kept(page)).toContainText('as first kept');

			await letSavesGo();
			await expect(kept(page)).toContainText('as changed');
			await expect(kept(page)).toHaveAttribute('data-outbox-state', 'pending');
			await expect(field(page)).toHaveValue('something new');
		});
	}

	/** Keeps a moment on Home, then presses its *Edit* just after a send has asked for the list; returns the row and how many sends left. */
	async function pressEditAsSendStarts(page: Page, context: BrowserContext, text: string) {
		await shutStella(context);
		const row = page.getByTestId('outbox').locator('article');
		const refused = nextTurnedAway(page);
		await mention(page, 'Lena', /Lena Brunner/);
		await page.getByLabel('What happened?').pressSequentially(text);
		await page.getByRole('button', { name: /^Save/ }).click();
		await refused;
		await expect(row).toHaveAttribute('data-outbox-state', 'pending');
		let sent = 0;
		page.on('request', (request) => {
			if (request.url().endsWith('/api/commands')) sent++;
		});

		const letSavesGo = await holdUpSaves(page);
		await page.evaluate(() => window.dispatchEvent(new Event('online')));
		await row.getByRole('button', { name: 'Edit' }).click();
		await letSavesGo();
		return { row, sent: () => sent };
	}

	test('Edit pressed on a kept moment as a send starts opens it, and the send leaves it out', async ({
		page,
		context
	}) => {
		const { row, sent } = await pressEditAsSendStarts(page, context, 'pressed as a send starts');
		await expect(page.getByLabel('What happened?')).toHaveValue(/pressed as a send starts/);
		await expect(row).toHaveAttribute('data-outbox-state', 'held');
		expect(sent()).toBe(0);
	});

	test('a kept moment whose Edit the device could not store as a send starts waits again', async ({
		page,
		context
	}) => {
		// The first write that opens an item fails, as on a full device.
		await page.evaluate(() => {
			const put = IDBObjectStore.prototype.put;
			IDBObjectStore.prototype.put = function (items: { state: string }[], key?: IDBValidKey) {
				if (!items.some((item) => item.state === 'held')) return put.call(this, items, key);
				IDBObjectStore.prototype.put = put;
				throw new DOMException('Full', 'QuotaExceededError');
			};
		});
		const { row, sent } = await pressEditAsSendStarts(
			page,
			context,
			'could not be opened at first'
		);
		const field = page.getByLabel('What happened?');
		// It is sent after all, and turned away.
		await expect.poll(sent).toBe(1);
		await expect(row).toHaveAttribute('data-outbox-state', 'pending');
		await expect(field).toHaveValue('');
		await row.getByRole('button', { name: 'Edit' }).click();
		await expect(field).toHaveValue(/could not be opened at first/);
	});

	test('Edit is refused once another tab sends the moment, also after a send of this tab failed to start', async ({
		page,
		context
	}) => {
		await shutStella(context);
		const row = page.getByTestId('outbox').locator('article');
		const refused = nextTurnedAway(page);
		await mention(page, 'Lena', /Lena Brunner/);
		await page.getByLabel('What happened?').pressSequentially('sent by another tab');
		await page.getByRole('button', { name: /^Save/ }).click();
		await refused;
		await expect(row).toHaveAttribute('data-outbox-state', 'pending');

		const failed = page.waitForEvent('console', (message) =>
			message.text().startsWith('Could not send the outbox')
		);
		await page.evaluate(() => {
			const put = IDBObjectStore.prototype.put;
			IDBObjectStore.prototype.put = function () {
				IDBObjectStore.prototype.put = put;
				throw new DOMException('Full', 'QuotaExceededError');
			};
			window.dispatchEvent(new Event('online'));
		});
		await failed;
		// The other tab takes it; this one has not read the list again and still offers *Edit*.
		await page.evaluate(
			() =>
				new Promise<void>((resolve, reject) => {
					const opening = indexedDB.open('stella-outbox');
					opening.onerror = () => reject(opening.error);
					opening.onsuccess = () => {
						const change = opening.result.transaction('outbox', 'readwrite');
						const store = change.objectStore('outbox');
						const read = store.get('items');
						read.onsuccess = () => {
							const items = read.result as { state: string }[];
							store.put(
								items.map((item) => ({ ...item, state: 'sending' })),
								'items'
							);
						};
						change.oncomplete = () => {
							opening.result.close();
							resolve();
						};
					};
				})
		);
		await row.getByRole('button', { name: 'Edit' }).click();
		await expect(row).toHaveAttribute('data-outbox-state', 'sending');
		await expect(page.getByLabel('What happened?')).toHaveValue('');
	});

	test('a note left open for editing offers no Edit on Home before its send is over', async ({
		page,
		context
	}) => {
		await addPerson(page, 'Flacka', 'Vogelsang');
		await shutStella(context);
		await keepNote(page, 'left while open');
		await keptNote(page).getByRole('button', { name: 'Edit' }).click();
		await expect(keptNote(page)).toHaveAttribute('data-outbox-state', 'held');

		const letSavesGo = await holdUpSaves(page);
		await page.getByRole('link', { name: 'Home' }).first().click();
		const row = page.getByTestId('outbox').locator('article');
		await expect(row).toHaveAttribute('data-outbox-state', 'held');
		const states = await row.evaluateHandle((article) => {
			const seen: (string | null)[] = [];
			new MutationObserver(() => seen.push(article.getAttribute('data-outbox-state'))).observe(
				article,
				{ attributeFilter: ['data-outbox-state'] }
			);
			return seen;
		});
		const refused = nextTurnedAway(page);
		await letSavesGo();
		await refused;
		await expect(row).toHaveAttribute('data-outbox-state', 'pending');
		expect(await states.jsonValue()).toEqual(['sending', 'pending']);
	});

	test('opening a second kept moment on Home lets the first one go, and both arrive', async ({
		page,
		context
	}) => {
		const run = test.info().repeatEachIndex;
		const texts = [
			`first of two on Home, run ${run}`,
			`second of two on Home, run ${run}`
		] as const;
		await shutStella(context);
		const kept = page.getByTestId('outbox').locator('article');
		for (const text of texts) {
			await mention(page, 'Lena', /Lena Brunner/);
			await page.getByLabel('What happened?').pressSequentially(text);
			await page.getByRole('button', { name: /^Save/ }).click();
			await expect(kept.filter({ hasText: text })).toHaveAttribute('data-outbox-state', 'pending');
		}
		await editOneAfterTheOther(kept, ...texts);

		await page.getByRole('link', { name: 'People' }).first().click();
		await expect(page.getByRole('heading', { name: 'People' })).toBeVisible();
		await page.getByRole('link', { name: 'Home' }).first().click();
		await backInReach(context);
		for (const text of texts)
			await expect(page.getByTestId('stream').getByText(text)).toBeVisible();
	});

	test('opening a second kept moment on a person’s page lets the first one go, and both arrive', async ({
		page,
		context
	}) => {
		await addPerson(page, 'Momentb', 'Vogelsang');
		const run = test.info().repeatEachIndex;
		const texts = [
			`first of two on her page, run ${run}`,
			`second of two on her page, run ${run}`
		] as const;
		await shutStella(context);
		const composer = page.getByTestId('story-composer');
		const kept = page.getByTestId('kept-moments').locator('article');
		for (const text of texts) {
			await page
				.getByTestId('identity-actions')
				.getByRole('link', { name: 'Write a moment' })
				.click();
			await composer.locator('[data-moment-body]').fill(text);
			await composer.getByRole('button', { name: /^Save/ }).click();
			await expect(kept.filter({ hasText: text })).toHaveAttribute('data-outbox-state', 'pending');
			await expect(composer).toHaveCount(0);
		}
		await editOneAfterTheOther(kept, ...texts);

		await page.getByRole('link', { name: 'Home' }).first().click();
		await expect(page.getByTestId('outbox').locator('article')).toHaveCount(2);
		await backInReach(context);
		for (const text of texts)
			await expect(page.getByTestId('stream').getByText(text)).toBeVisible();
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
