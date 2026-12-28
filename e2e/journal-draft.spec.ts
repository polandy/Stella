import { readFileSync } from 'node:fs';
import { DEMO_ADMIN_PASSWORD, DEMO_MEMBER_EMAIL } from '../src/lib/server/db/demo-constants';
import { expect, FIXED_NOW, test, type Locator, type Page, type Route } from './test';
import { appReady, pickDay, signIn } from './app';
import { follow, onNewPerson, story, toast } from './moment-toast';
import { expectFitsWidth, SCHEMES } from './width';

// The moment left unsaved on a journal page comes back on this device (docs/dev/02 §2.20), a private one veiled (§2.10.1).

// Its own session: signing out must not end the stored one.
test.use({ shiftedDate: false, storageState: { cookies: [], origins: [] } });

const PICTURE = {
	name: 'a.png',
	mimeType: 'image/png',
	buffer: readFileSync('e2e/fixtures/monica-photos/photos/ottilie-avatar.png')
};
const TEXT = 'Across the garden';
const SIZES = [
	{ width: 400, height: 860 },
	{ width: 744, height: 1133 },
	{ width: 1280, height: 800 }
] as const;

const form = (page: Page) => page.locator('form[action="?/save"]');
const text = (scope: Locator) => scope.getByRole('textbox', { name: 'Moment', exact: true });
const title = (scope: Locator) => scope.getByRole('textbox', { name: 'Title (optional)' });
const audience = (scope: Locator) => scope.getByRole('switch', { name: 'Share with household' });
const write = (page: Page) => page.getByRole('button', { name: 'Write a moment' });
const back = (page: Page) => page.getByTestId('draft-back');
const veiled = (page: Page) => page.getByTestId('draft-veiled');
const show = (page: Page) =>
	veiled(page).getByRole('button', { name: 'Private moment, hidden. Show' });
const undo = (page: Page) =>
	toast(page).filter({ hasText: 'Moment discarded' }).getByRole('button', { name: 'Undo' });
const card = (page: Page, says: string) => page.locator('main article', { hasText: says });

async function composeOnNewPerson(page: Page): Promise<Locator> {
	await onNewPerson(page);
	await follow(page.getByRole('link', { name: 'Open journal' }));
	await expect(page).toHaveURL(/\/journal$/);
	await write(page).click();
	await expect(text(form(page))).toBeFocused();
	return form(page);
}

async function reload(page: Page): Promise<void> {
	await page.reload();
	await appReady(page);
}

/** The page is up and brought nothing back; a draft opens the form as the page mounts, before `appReady`. */
async function expectNoDraft(page: Page): Promise<void> {
	await appReady(page);
	await expect(write(page)).toBeVisible();
	await expect(form(page)).toHaveCount(0);
	await expect(veiled(page)).toHaveCount(0);
}

async function pickPicture(page: Page, scope: Locator): Promise<void> {
	await scope.getByRole('button', { name: 'Add photos' }).click();
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('menuitem', { name: 'From this device' }).click();
	await (await chooser).setFiles([PICTURE]);
	await expect(scope.getByTestId('picked-photo')).toHaveCount(1);
}

async function refuse(route: Route): Promise<void> {
	const { commands } = route.request().postDataJSON() as { commands: { id: string }[] };
	const answers = commands.map(({ id }) => ({ id, status: 'refused', reason: 'Not today.' }));
	await route.fulfill({ json: { answers } });
}

const toPerson = (page: Page) =>
	follow(
		page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: /Undine/ })
	);

/** Holds the browser's decoding: a save is pressed but not yet in the outbox until what this returns is called. */
async function holdPhotos(page: Page): Promise<() => Promise<void>> {
	await page.evaluate(() => {
		const decode = window.createImageBitmap.bind(window);
		const held = Promise.withResolvers<void>();
		Object.assign(window, {
			releasePhotos: held.resolve,
			createImageBitmap: async (...args: Parameters<typeof decode>) => {
				await held.promise;
				return decode(...args);
			}
		});
	});
	return () =>
		page.evaluate(() => (window as typeof window & { releasePhotos(): void }).releasePhotos());
}

/** Saves, and leaves for the person's page before Stella answers; returns what lets the refusal through. */
async function leaveWhileSaving(page: Page, open: Locator): Promise<() => void> {
	const answer = Promise.withResolvers<void>();
	await page.route('**/api/commands', async (route) => {
		await answer.promise;
		await refuse(route);
	});
	const sent = page.waitForRequest('**/api/commands');
	await open.getByRole('button', { name: 'Save moment' }).click();
	await sent;
	await toPerson(page);
	await expect(page).not.toHaveURL(/\/journal$/);
	return answer.resolve;
}

const keptDrafts = (page: Page) =>
	page.evaluate(
		() => Object.keys(localStorage).filter((key) => key.startsWith('stella.draft.')).length
	);

/** How many saves the device's outbox holds. */
const queuedSaves = (page: Page) =>
	page.evaluate(
		() =>
			new Promise<number>((resolve, reject) => {
				const opening = indexedDB.open('stella-outbox');
				opening.onerror = () => reject(opening.error);
				opening.onsuccess = () => {
					const read = opening.result.transaction('outbox').objectStore('outbox').get('items');
					read.onsuccess = () => {
						opening.result.close();
						resolve((read.result as unknown[] | undefined)?.length ?? 0);
					};
				};
			})
	);

async function signInAsMember(page: Page): Promise<void> {
	await page.goto('/login');
	await page.getByLabel('Email').fill(DEMO_MEMBER_EMAIL);
	await page.getByLabel('Password').fill(DEMO_ADMIN_PASSWORD);
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
});

test('a reload brings back text, person, title and day, and leaves the cursor alone', async ({
	page
}) => {
	const open = await composeOnNewPerson(page);
	await expect(back(page)).toHaveCount(0);
	await pickDay(open, '2019-03-09');
	await title(open).fill('First steps');
	await text(open).pressSequentially('In the garden with @Lena');
	await page.getByRole('option', { name: /Lena Brunner/ }).click();
	const typed = await text(open).inputValue();

	await reload(page);
	await expect(text(open)).toHaveValue(typed);
	await expect(title(open)).toHaveValue('First steps');
	await expect(open.getByRole('button', { name: /^Day: .*9 Mar.*2019$/ })).toBeVisible();
	await expect(audience(open)).toBeChecked();
	await expect(back(page)).toContainText('Brought back, not saved yet.');
	await expect(text(open)).not.toBeFocused();

	// The person is still the one picked, not a name typed: the saved moment links them.
	await open.getByRole('button', { name: 'Save moment' }).click();
	await expect(open).toHaveCount(0);
	await expect(
		card(page, 'In the garden').getByRole('link', { name: /Lena/ }).first()
	).toHaveAttribute('href', /^\/contacts\/.+/);
	await reload(page);
	await expectNoDraft(page);
});

test('leaving the page keeps it, for that journal alone', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	const journal = page.url();
	await text(open).fill(TEXT);
	await composeOnNewPerson(page);
	await expect(text(open)).toHaveValue('');
	await expect(back(page)).toHaveCount(0);
	await page.goto(journal);
	await expect(text(open)).toHaveValue(TEXT);
});

test('Cancel removes it, and its Undo keeps it again', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	await text(open).fill(TEXT);
	await open.getByRole('button', { name: 'Cancel' }).click();
	await undo(page).click();
	await expect(text(open)).toHaveValue(TEXT);
	await reload(page);
	await expect(text(open)).toHaveValue(TEXT);
	await open.getByRole('button', { name: 'Cancel' }).click();
	await expect(open).toHaveCount(0);
	await reload(page);
	await expectNoDraft(page);
});

test('Discard on the line puts it away, with Undo', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	await text(open).fill(TEXT);
	await reload(page);
	await back(page).getByRole('button', { name: 'Discard' }).click();
	await expect(open).toHaveCount(0);
	await expect(write(page)).toBeFocused();
	await undo(page).click();
	await expect(text(open)).toHaveValue(TEXT);
	await back(page).getByRole('button', { name: 'Discard' }).click();
	await reload(page);
	await expectNoDraft(page);
});

test('a draft that had a photo says it came back without, a photo alone does not come back', async ({
	page
}) => {
	const open = await composeOnNewPerson(page);
	await pickPicture(page, open);
	await reload(page);
	await expectNoDraft(page);

	await write(page).click();
	await pickPicture(page, open);
	await text(open).fill(TEXT);
	// Twice: what was lost the first time is still said the second.
	for (let visit = 0; visit < 2; visit++) {
		await reload(page);
		await expect(text(open)).toHaveValue(TEXT);
		await expect(open.getByTestId('picked-photo')).toHaveCount(0);
		await expect(back(page)).toContainText('Brought back without its photos. Pick them again.');
	}
});

test('a private one comes back veiled, and shows for a tap', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	await title(open).fill('Not for everyone');
	await text(open).fill(TEXT);
	await audience(open).uncheck({ force: true });

	await reload(page);
	await expect(show(page)).toBeVisible();
	await expect(veiled(page)).toContainText('Today');
	await expect(open).toHaveCount(0);
	const words = await page.locator('main').innerText();
	expect(words).not.toContain('garden');
	expect(words).not.toContain('everyone');

	// Put away and taken back unseen, it is still veiled.
	await back(page).getByRole('button', { name: 'Discard' }).click();
	await expect(veiled(page)).toHaveCount(0);
	await undo(page).click();
	await expect(show(page)).toBeVisible();
	await expect(open).toHaveCount(0);

	await show(page).click();
	await expect(text(open)).toHaveValue(TEXT);
	await expect(title(open)).toHaveValue('Not for everyone');
	await expect(audience(open)).not.toBeChecked();
	await expect(text(open)).toBeFocused();
});

test('a reload while a save is on its way does not bring back what is then saved', async ({
	page
}) => {
	const open = await composeOnNewPerson(page);
	await text(open).fill(TEXT);
	const commands = '**/api/commands';
	await page.route(commands, () => {});
	const sent = page.waitForRequest(commands);
	await open.getByRole('button', { name: 'Save moment' }).click();
	await sent;
	await page.unroute(commands);
	await reload(page);
	await expect(card(page, TEXT)).toHaveCount(1);
	await expect(form(page)).toHaveCount(0);
});

test('a refused save stays in the form and is still kept', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	await text(open).fill(TEXT);
	await page.route('**/api/commands', refuse);
	await open.getByRole('button', { name: 'Save moment' }).click();
	await expect(open).toContainText('Not today.');
	await reload(page);
	await expect(text(open)).toHaveValue(TEXT);
});

test('a save refused after the page was left is there on the next visit', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	await text(open).fill(TEXT);
	const answer = await leaveWhileSaving(page, open);
	expect(await keptDrafts(page)).toBe(0);
	answer();
	await expect.poll(() => keptDrafts(page)).toBe(1);
	await follow(page.getByRole('link', { name: 'Open journal' }));
	await expect(text(open)).toHaveValue(TEXT);
	await expect(back(page)).toBeVisible();
});

test('a save refused after something new was started stands above it', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	await text(open).fill(TEXT);
	const answer = await leaveWhileSaving(page, open);
	await follow(page.getByRole('link', { name: 'Open journal' }));
	await write(page).click();
	await text(open).fill('Something new');
	answer();
	await expect(text(open)).toHaveValue(`${TEXT}\n\nSomething new`);
	await reload(page);
	await expect(text(open)).toHaveValue(`${TEXT}\n\nSomething new`);
});

test('a save refused while a later one is on its way is not lost with it', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	await text(open).fill(TEXT);
	const first = Promise.withResolvers<void>();
	let sent = 0;
	await page.route('**/api/commands', async (route) => {
		if (sent++ > 0) return route.continue();
		await first.promise;
		await refuse(route);
	});
	const firstSent = page.waitForRequest('**/api/commands');
	await open.getByRole('button', { name: 'Save moment' }).click();
	await firstSent;
	await toPerson(page);
	await follow(page.getByRole('link', { name: 'Open journal' }));
	await write(page).click();
	await text(open).fill('Saved after it');
	await open.getByRole('button', { name: 'Save moment' }).click();
	// The outbox holds the second one, which waits behind the first.
	await expect.poll(() => keptDrafts(page)).toBe(0);
	first.resolve();
	await expect(card(page, 'Saved after it')).toHaveCount(1);
	await expect(text(open)).toHaveValue(TEXT);
	await reload(page);
	await expect(text(open)).toHaveValue(TEXT);
});

for (const over of ['https', 'plain http'] as const) {
	test.describe(`over ${over}`, () => {
		test.beforeEach(async ({ page }) => {
			if (over === 'https') return;
			// What a browser leaves out on a page that is not secure.
			await page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, 'locks'));
			await reload(page);
			expect(await page.evaluate(() => 'locks' in navigator)).toBe(false);
		});

		test('a save whose photos are still processed is not shown as unsaved in the journal opened again', async ({
			page
		}) => {
			const open = await composeOnNewPerson(page);
			await pickPicture(page, open);
			await text(open).fill(TEXT);
			const releasePhotos = await holdPhotos(page);
			await open.getByRole('button', { name: 'Save moment' }).click();
			await toPerson(page);
			await follow(page.getByRole('link', { name: 'Open journal' }));
			await expectNoDraft(page);
			await releasePhotos();
			await expect(card(page, TEXT)).toHaveCount(1);
			await expect(form(page)).toHaveCount(0);
			await reload(page);
			await expect(card(page, TEXT)).toHaveCount(1);
			await expectNoDraft(page);
		});

		test('a reload while the photos of a save are processed brings its text back', async ({
			page
		}) => {
			const open = await composeOnNewPerson(page);
			await pickPicture(page, open);
			await text(open).fill(TEXT);
			await holdPhotos(page);
			await open.getByRole('button', { name: 'Save moment' }).click();
			await reload(page);
			await expect(text(open)).toHaveValue(TEXT);
			await expect(back(page)).toContainText('Brought back without its photos.');
			await expect(card(page, TEXT)).toHaveCount(0);
		});
	});
}

for (const end of ['goes through', 'is cut off with its tab'] as const) {
	test(`a save that ${end} is shown as unsaved in another tab only if it never got through`, async ({
		page,
		context
	}) => {
		const open = await composeOnNewPerson(page);
		const journal = page.url();
		await pickPicture(page, open);
		await text(open).fill(TEXT);
		const releasePhotos = await holdPhotos(page);
		await open.getByRole('button', { name: 'Save moment' }).click();
		await expect(text(open)).not.toBeEditable();
		const other = await context.newPage();
		await other.goto(journal);
		await expectNoDraft(other);

		if (end === 'goes through') {
			await releasePhotos();
			await expect(card(page, TEXT)).toHaveCount(1);
			await reload(other);
			await expect(card(other, TEXT)).toHaveCount(1);
			await expectNoDraft(other);
		} else {
			await page.close();
			await expect(text(form(other))).toHaveValue(TEXT);
			await expect(text(form(other))).not.toBeFocused();
			await reload(other);
			await expect(text(form(other))).toHaveValue(TEXT);
			await expect(card(other, TEXT)).toHaveCount(0);
		}
	});
}

test('what was written in a reopened form and left is not deleted by the earlier save', async ({
	page
}) => {
	const open = await composeOnNewPerson(page);
	await pickPicture(page, open);
	await text(open).fill(TEXT);
	const releasePhotos = await holdPhotos(page);
	await open.getByRole('button', { name: 'Save moment' }).click();
	await toPerson(page);
	await follow(page.getByRole('link', { name: 'Open journal' }));
	await write(page).click();
	await text(open).fill('Written since');
	await toPerson(page);
	await releasePhotos();
	await expect(story(page, TEXT)).toHaveCount(1);
	await follow(page.getByRole('link', { name: 'Open journal' }));
	await expect(card(page, TEXT)).toHaveCount(1);
	await expect(text(open)).toHaveValue('Written since');
});

for (const opened of ['once it is saved', 'after the refusal', 'before the refusal'] as const) {
	test(`a save processing its photos is not brought back with one refused meanwhile, journal opened ${opened}`, async ({
		page
	}) => {
		const open = await composeOnNewPerson(page);
		await text(open).fill(TEXT);
		const refuseFirst = await leaveWhileSaving(page, open);
		await follow(page.getByRole('link', { name: 'Open journal' }));
		await write(page).click();
		await pickPicture(page, open);
		await text(open).fill('Saved after it');
		const releasePhotos = await holdPhotos(page);
		await open.getByRole('button', { name: 'Save moment' }).click();
		await toPerson(page);
		const openJournal = () => follow(page.getByRole('link', { name: 'Open journal' }));

		if (opened === 'before the refusal') {
			await openJournal();
			await expectNoDraft(page);
		}
		refuseFirst();
		// The refused one, beside the draft of the one being saved.
		await expect.poll(() => keptDrafts(page)).toBe(2);
		await page.unroute('**/api/commands');
		if (opened === 'after the refusal') await openJournal();
		if (opened !== 'once it is saved') await expect(text(open)).toHaveValue(TEXT);
		await releasePhotos();
		await expect.poll(() => keptDrafts(page)).toBe(1);
		if (opened === 'once it is saved') await openJournal();
		await expect(card(page, 'Saved after it')).toHaveCount(1);
		await expect(text(open)).toHaveValue(TEXT);
		await reload(page);
		await expect(text(open)).toHaveValue(TEXT);
	});
}

test('title and text hold still while a save is on its way, and open again when it is refused', async ({
	page
}) => {
	const open = await composeOnNewPerson(page);
	await text(open).fill(TEXT);
	const answer = Promise.withResolvers<void>();
	await page.route('**/api/commands', async (route) => {
		await answer.promise;
		await refuse(route);
	});
	await text(open).pressSequentially(' with @Lena');
	const offered = page.getByRole('option', { name: /Lena Brunner/ });
	await expect(offered).toBeVisible();
	const typed = await text(open).inputValue();
	await open.getByRole('button', { name: 'Save moment' }).click();
	await expect(text(open)).not.toBeEditable();
	// Nor does the list write into it.
	await expect(offered).toHaveCount(0);
	await text(open).click();
	await text(open).press('Enter');
	await expect(offered).toHaveCount(0);
	await expect(text(open)).toHaveValue(typed);
	await expect(title(open)).not.toBeEditable();
	answer.resolve();
	await expect(open).toContainText('Not today.');
	await expect(text(open)).toBeEditable();
	await expect(title(open)).toBeEditable();
	await expect(text(open)).toHaveValue(typed);
});

test('a save written after a reopened form is not brought back again by the earlier one', async ({
	page
}) => {
	const open = await composeOnNewPerson(page);
	await pickPicture(page, open);
	await text(open).fill(TEXT);
	const releasePhotos = await holdPhotos(page);
	const answer = Promise.withResolvers<void>();
	await page.route('**/api/commands', async (route) => {
		await answer.promise;
		await route.continue();
	});
	await open.getByRole('button', { name: 'Save moment' }).click();
	await toPerson(page);
	await follow(page.getByRole('link', { name: 'Open journal' }));
	await write(page).click();
	await text(open).fill('Written since');
	await open.getByRole('button', { name: 'Save moment' }).click();
	// Only the draft of the earlier one, not in the outbox yet.
	await expect.poll(() => queuedSaves(page)).toBe(1);
	expect(await keptDrafts(page)).toBe(1);
	await releasePhotos();
	// The earlier one is in the outbox too now.
	await expect.poll(() => queuedSaves(page)).toBe(2);
	expect(await keptDrafts(page)).toBe(0);
	answer.resolve();
	await expect(card(page, 'Written since')).toHaveCount(1);
	await expect(card(page, TEXT)).toHaveCount(1);
});

test('another member on the same device does not see it, and it waits for its own', async ({
	page,
	context
}) => {
	const open = await composeOnNewPerson(page);
	const journal = page.url();
	await text(open).fill(TEXT);
	// The session is gone without a sign-out.
	await context.clearCookies();
	await signInAsMember(page);
	await page.goto(journal);
	await expectNoDraft(page);
	await expect(page.getByText(TEXT)).toHaveCount(0);

	await context.clearCookies();
	await signIn(page);
	await page.goto(journal);
	await expect(text(open)).toHaveValue(TEXT);
});

for (const from of ['the account menu', 'Settings'] as const) {
	test(`signing out from ${from} removes it`, async ({ page }) => {
		const open = await composeOnNewPerson(page);
		const journal = page.url();
		await text(open).fill(TEXT);
		await reload(page);
		await expect(text(open)).toHaveValue(TEXT);

		if (from === 'Settings') {
			await page.goto('/settings');
			await appReady(page);
			await page
				.locator('main')
				.getByRole('button', { name: /^Sign out/ })
				.click();
		} else {
			const menu = page.locator('details', { hasText: 'Sign out' });
			await menu.locator('summary').click();
			await menu.getByRole('button', { name: 'Sign out' }).click();
		}
		await expect(page).toHaveURL(/\/login\?signedOut=1$/);
		await signIn(page);
		await page.goto(journal);
		await expectNoDraft(page);
	});
}

for (const answer of ['Keep and sign out', 'Discard and sign out'] as const) {
	test(`${answer}, asked while a saved one is unsent, removes the unsaved one`, async ({
		page
	}) => {
		const open = await composeOnNewPerson(page);
		const journal = page.url();
		await page.route('**/api/commands', (route) => route.abort());
		await text(open).fill('Saved but unsent');
		await open.getByRole('button', { name: 'Save moment' }).click();
		await expect(open).toHaveCount(0);
		await write(page).click();
		await text(open).fill(TEXT);
		expect(await keptDrafts(page)).toBe(1);

		const menu = page.locator('details', { hasText: 'Sign out' });
		await menu.locator('summary').click();
		await menu.getByRole('button', { name: 'Sign out' }).click();
		await page.getByRole('alertdialog').getByRole('button', { name: answer }).click();
		await expect(page).toHaveURL(/\/login/);
		await page.unroute('**/api/commands');
		await signIn(page);
		await page.goto(journal);
		await expectNoDraft(page);
		expect(await keptDrafts(page)).toBe(0);
	});
}

test('the form with its line, and the veiled one, fit every width with one filled button at most', async ({
	page
}) => {
	const open = await composeOnNewPerson(page);
	await pickPicture(page, open);
	await text(open).fill(TEXT);
	const primaries = page.locator('main .btn.primary').filter({ visible: true });
	const everywhere = async (shown: Locator) => {
		for (const size of SIZES) {
			for (const colorScheme of SCHEMES) {
				await page.setViewportSize(size);
				await page.emulateMedia({ colorScheme });
				await expect(shown).toBeVisible();
				await expectFitsWidth(page);
			}
		}
	};
	await reload(page);
	await everywhere(open);
	await expect(primaries).toHaveCount(1);
	await expect(primaries).toContainText('Save moment');

	await audience(open).uncheck({ force: true });
	await reload(page);
	await everywhere(show(page));
	await expect(primaries).toHaveCount(0);
});
