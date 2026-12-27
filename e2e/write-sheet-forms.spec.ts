import { expect, test, type Locator, type Page } from './test';
import { REPORT_REACHABILITY } from '../src/lib/pwa/reachability';
import { LOCALE_COOKIE } from '../src/lib/i18n/locales';
import { addPerson, appReady, pickPerson, signIn } from './app';
import { atPhoneLooks, expectFitsWidth, FITTED_SIZES } from './width';

// The short forms under the write field (docs/dev/02 §2.22.1); each case notes things about a person of its own.

const PHONE = { width: 412, height: 915 };
const SENTENCE = 'Baked bread with the neighbours';
const SIGNED_OUT = /Not saved: you are signed out\. Sign in, then save again\./;

/** Six letters no other attempt shares. */
const letters = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');

async function addOwnPerson(page: Page) {
	const first = `Quill${letters()}`;
	const last = `Former${letters()}`;
	await addPerson(page, first, last);
	return { first, name: `${first} ${last}`, url: page.url() };
}

const field = (page: Page) => page.getByLabel('What happened?');
const form = (page: Page) => page.getByTestId('quick-form');
const chip = (page: Page, name: string) =>
	page.getByTestId('quick-forms').getByRole('button', { name });
const person = (page: Page, label = 'For whom') =>
	form(page).getByRole('combobox', { name: label });
const toast = (page: Page, text: string) => page.getByText(text);

async function openHome(page: Page): Promise<void> {
	await page.goto('/');
	await appReady(page);
}

async function openSheet(page: Page): Promise<void> {
	await page.locator('nav').getByRole('link', { name: 'Write a moment' }).click();
	await expect(page.getByTestId('compose-sheet')).toBeVisible();
}

/** Counts what the forms send. */
function posted(page: Page): string[] {
	const sent: string[] = [];
	page.on('request', (request) => {
		if (/\?\/add(Gift|Todo)$/.test(request.url())) sent.push(request.url());
	});
	return sent;
}

const reportReach = (page: Page, reachable: boolean) =>
	page.evaluate(
		(data) => {
			navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data }));
		},
		{ type: REPORT_REACHABILITY, reachable }
	);

const firstName = (page: Page) => form(page).getByLabel('First name');
const addIt = (page: Page) => form(page).getByRole('button', { name: 'Add person' });
const NOT_SAVED = 'The text you typed above is not saved by this.';
const KNOW_THEM =
	'Add a last name or a description, so this person can be told apart from others of the same name later.';

/** Counts what the person form sends. */
function added(page: Page): string[] {
	const sent: string[] = [];
	page.on('request', (request) => {
		if (request.method() === 'POST' && new URL(request.url()).pathname === '/contacts/new')
			sent.push(request.url());
	});
	return sent;
}

test.describe('phone', () => {
	test.use({ viewport: PHONE });

	test('New person with a first name and a line opens the new person’s page', async ({ page }) => {
		await signIn(page);
		await openHome(page);
		await openSheet(page);
		await field(page).fill(SENTENCE);
		await chip(page, 'New person').click();
		await expect(form(page)).toContainText(
			'A first name plus a last name or a short line is enough.'
		);
		await expect(form(page).getByText(NOT_SAVED)).toHaveCount(0);
		const first = `Nova${letters()}`;
		await firstName(page).fill(first);
		await form(page).getByLabel('One line about them').fill('met at the lake');
		await addIt(page).click();

		await expect(page.getByRole('heading', { name: first })).toBeVisible();
		await expect(toast(page, `Added: ${first}`)).toBeVisible();
		await expect(page.getByText('met at the lake').first()).toBeVisible();
		// Back on Home the sentence is still there.
		await page.goBack();
		await expect(field(page)).toHaveValue(SENTENCE);
	});

	test('a first name and a last name are enough too', async ({ page }) => {
		await signIn(page);
		await openHome(page);
		await openSheet(page);
		await chip(page, 'New person').click();
		const first = `Nova${letters()}`;
		await firstName(page).fill(first);
		await form(page).getByLabel('Last name').fill('Lakeside');
		await addIt(page).click();
		await expect(page.getByRole('heading', { name: `${first} Lakeside` })).toBeVisible();
	});

	test('an empty first name shows A first name is needed.', async ({ page }) => {
		await signIn(page);
		const sent = added(page);
		await openHome(page);
		await openSheet(page);
		await chip(page, 'New person').click();
		await firstName(page).fill('  ');
		await addIt(page).click();
		await expect(form(page).getByRole('alert')).toHaveText('A first name is needed.');
		await expect(firstName(page)).toBeFocused();

		await firstName(page).fill('Ada');
		await expect(form(page).getByRole('alert')).toHaveCount(0);
		await expect(form(page).getByText('One line about them', { exact: true })).toBeVisible();
		await addIt(page).click();
		await expect(form(page).getByRole('alert')).toHaveText(KNOW_THEM);
		await expect(form(page).getByLabel('One line about them')).toBeFocused();
		await form(page).getByLabel('Last name').fill('L');
		await expect(form(page).getByRole('alert')).toHaveCount(0);
		await expect(form(page).getByLabel('One line about them (optional)')).toBeVisible();
		expect(sent).toEqual([]);

		await form(page).getByRole('button', { name: 'Cancel' }).click();
		await expect(chip(page, 'New person')).toBeFocused();
	});

	test('the person form fits at phone sizes in both schemes', async ({ page }) => {
		await signIn(page);
		await openHome(page);
		await openSheet(page);
		await chip(page, 'New person').click();
		await addIt(page).click();
		await expect(form(page).getByRole('alert')).toBeVisible();
		await atPhoneLooks(page, async () => {
			await expect(addIt(page)).toBeInViewport({ ratio: 1 });
		});
		for (const size of [
			{ width: 360, height: 800 },
			{ width: 390, height: 844 },
			{ width: 1194, height: 834 }
		]) {
			await page.setViewportSize(size);
			await expectFitsWidth(page);
		}
	});

	test('says what is missing, keeps the sentence, and notes a to-do and a gift idea', async ({
		page
	}) => {
		await signIn(page);
		const who = await addOwnPerson(page);
		const sent = posted(page);
		await openHome(page);
		await openSheet(page);
		await field(page).fill(SENTENCE);

		await chip(page, 'Gift idea').click();
		await expect(field(page)).toBeHidden();
		await expect(form(page)).toBeFocused();
		await expect(form(page).getByRole('radio', { name: 'Any time' })).toBeChecked();
		await form(page).getByRole('button', { name: 'Save idea' }).click();
		await expect(form(page).getByRole('alert')).toHaveText('Choose who the idea is for.');
		await expect(person(page)).toBeFocused();
		await expect(page.getByTestId('person-search-panel')).toBeHidden();
		// The field already has the focus, so only the click can open its list.
		await person(page).click();
		await expect(page.getByTestId('person-search-panel')).toBeVisible();
		await pickPerson(person(page), who.name);
		await expect(form(page).getByRole('alert')).toHaveCount(0);
		await expect(form(page).getByLabel('What?')).toBeFocused();
		await form(page).getByLabel('What?').fill('   ');
		await form(page).getByRole('button', { name: 'Save idea' }).click();
		await expect(form(page).getByRole('alert')).toHaveText('Say what the idea is.');
		await expect(form(page).getByLabel('What?')).toBeFocused();
		await form(page).getByLabel('What?').fill('A');
		await expect(form(page).getByRole('alert')).toHaveCount(0);

		// The person is a chip that can be taken off again.
		await form(page)
			.getByRole('button', { name: `Remove ${who.name}` })
			.click();
		await expect(person(page)).toBeFocused();
		await person(page).press('Escape');

		await form(page).getByRole('button', { name: 'Cancel' }).click();
		await expect(field(page)).toHaveValue(SENTENCE);
		await expect(chip(page, 'Gift idea')).toBeFocused();
		expect(sent).toEqual([]);

		await chip(page, 'To-do').click();
		await expect(form(page).getByRole('radio', { name: 'Today' })).toBeChecked();
		await form(page).getByRole('button', { name: 'Save to-do' }).click();
		await expect(form(page).getByRole('alert')).toHaveText('Choose who the to-do is about.');
		await pickPerson(person(page, 'About whom'), who.name);
		await form(page).getByRole('button', { name: 'Save to-do' }).click();
		await expect(form(page).getByRole('alert')).toHaveText('Say what is to do.');
		const task = `Give back the book ${letters()}`;
		await form(page).getByLabel('What is to do?').fill(task);
		await form(page).getByRole('button', { name: 'Save to-do' }).click();
		await expect(page.getByTestId('compose-sheet')).toBeHidden();
		await expect(toast(page, `To-do saved for ${who.first}`)).toBeVisible();
		await expect(page.getByTestId('this-week')).toContainText(task);
		expect(sent).toHaveLength(1);

		await openSheet(page);
		await expect(field(page)).toHaveValue(SENTENCE);
		await chip(page, 'Gift idea').click();
		await pickPerson(person(page), who.name);
		const idea = `Cast-iron teapot ${letters()}`;
		await form(page).getByLabel('What?').fill(idea);
		await form(page).getByText('Christmas', { exact: true }).click();
		await form(page).getByRole('button', { name: 'Save idea' }).click();
		await expect(page.getByTestId('compose-sheet')).toBeHidden();
		await expect(toast(page, `Idea noted for ${who.first}`)).toBeVisible();
		await page.getByRole('link', { name: 'Open', exact: true }).last().click();
		await expect(page).toHaveURL(/#section-gifts$/);
		const gifts = page.locator('#section-gifts');
		// Months ahead, so it waits under *Later* with its Christmas on it.
		await gifts.getByRole('button', { name: /^Later/ }).click();
		await expect(gifts.getByText(idea)).toBeVisible();
		await expect(gifts).toContainText('Christmas 2050');

		// Ticked off again, so it does not stay on Home for later specs.
		await page.goto(who.url);
		await appReady(page);
		const todos = page.locator('#section-todos');
		await todos.getByRole('checkbox', { name: `Done: ${task}` }).click();
		await expect(todos.getByRole('checkbox', { name: `Done: ${task}` })).toBeChecked();
	});

	test('fits at phone sizes in both schemes', async ({ page }) => {
		await signIn(page);
		const who = await addOwnPerson(page);
		await openHome(page);
		await openSheet(page);
		for (const [open, label, save] of [
			['Gift idea', 'For whom', 'Save idea'],
			['To-do', 'About whom', 'Save to-do']
		] as const) {
			await chip(page, open).click();
			await form(page).getByRole('button', { name: save }).click();
			await expect(form(page).getByRole('alert')).toBeVisible();
			await atPhoneLooks(page, async () => {
				await expect(form(page).getByRole('button', { name: save })).toBeInViewport();
			});
			await pickPerson(person(page, label), who.name);
			await atPhoneLooks(page, async () => {
				await expect(form(page).getByTestId('quick-person')).toBeInViewport();
			});
			for (const size of [
				{ width: 360, height: 800 },
				{ width: 390, height: 844 }
			]) {
				await page.setViewportSize(size);
				await expectFitsWidth(page);
			}
			await page.setViewportSize(PHONE);
			await form(page).getByRole('button', { name: 'Cancel' }).click();
		}
	});
});

test.describe('touch', () => {
	test.use({ viewport: PHONE, hasTouch: true, isMobile: true });

	const atLeastTouchHigh = async (control: Locator) => {
		await expect(control).toBeVisible();
		expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
	};

	test('gives the person form 44 px controls', async ({ page }) => {
		await signIn(page);
		await openHome(page);
		await openSheet(page);
		await atLeastTouchHigh(chip(page, 'New person'));
		await chip(page, 'New person').click();
		for (const control of [
			firstName(page),
			form(page).getByLabel('Last name'),
			form(page).getByLabel('One line about them'),
			form(page).getByRole('button', { name: 'Cancel' }),
			addIt(page)
		]) {
			await atLeastTouchHigh(control);
		}
	});

	test('gives every control 44 px', async ({ page }) => {
		await signIn(page);
		const who = await addOwnPerson(page);
		await openHome(page);
		await openSheet(page);
		for (const [open, label, what, save] of [
			['Gift idea', 'For whom', 'What?', 'Save idea'],
			['To-do', 'About whom', 'What is to do?', 'Save to-do']
		] as const) {
			await atLeastTouchHigh(chip(page, open));
			await chip(page, open).click();
			await atLeastTouchHigh(person(page, label));
			await atLeastTouchHigh(form(page).getByLabel(what));
			for (const choice of await form(page).locator('fieldset label').all()) {
				await atLeastTouchHigh(choice);
			}
			await atLeastTouchHigh(form(page).getByRole('button', { name: 'Cancel' }));
			await atLeastTouchHigh(form(page).getByRole('button', { name: save }));
			await pickPerson(person(page, label), who.name);
			await atLeastTouchHigh(form(page).getByRole('button', { name: `Remove ${who.name}` }));
			await form(page).getByRole('button', { name: 'Cancel' }).click();
		}
	});
});

test.describe('desktop', () => {
	test('notes from Home’s own field, which comes back with its text', async ({ page }) => {
		await signIn(page);
		const who = await addOwnPerson(page);
		await openHome(page);
		await field(page).fill(SENTENCE);
		await chip(page, 'Gift idea').click();
		await pickPerson(person(page), who.name);
		await form(page).getByLabel('What?').fill(`Scarf ${letters()}`);
		await form(page).getByRole('button', { name: 'Save idea' }).click();
		await expect(toast(page, `Idea noted for ${who.first}`)).toBeVisible();
		await expect(form(page)).toHaveCount(0);
		await expect(field(page)).toHaveValue(SENTENCE);

		for (const size of FITTED_SIZES) {
			await page.setViewportSize(size);
			await expectFitsWidth(page);
		}
		await chip(page, 'To-do').click();
		await expectFitsWidth(page);
	});

	test('presets the person on their page', async ({ page }) => {
		await signIn(page);
		const who = await addOwnPerson(page);
		await appReady(page);
		await page
			.getByTestId('identity-actions')
			.getByRole('link', { name: 'Write a moment' })
			.click();
		await chip(page, 'To-do').click();
		await expect(form(page).getByTestId('quick-person')).toContainText(who.name);
		const task = `Ring back ${letters()}`;
		await form(page).getByLabel('What is to do?').fill(task);
		// *No day* posts an empty one.
		await form(page).getByText('No day', { exact: true }).click();
		await form(page).getByRole('button', { name: 'Save to-do' }).click();
		await expect(toast(page, `To-do saved for ${who.first}`)).toBeVisible();
		const todos = page.locator('#section-todos');
		await expect(todos.getByText(task)).toBeVisible();
		await expect(todos).not.toContainText('15 Jun');
		for (const size of [
			{ width: 360, height: 800 },
			{ width: 390, height: 844 },
			PHONE,
			{ width: 1194, height: 834 }
		]) {
			await page.setViewportSize(size);
			await expectFitsWidth(page);
		}
	});

	test('offers Birthday only for a known one, and files it as that birthday', async ({ page }) => {
		await signIn(page);
		const who = await addOwnPerson(page);
		await openHome(page);
		await chip(page, 'Gift idea').click();
		const birthday = form(page).getByRole('radio', { name: 'Birthday' });
		await pickPerson(person(page), who.name);
		await expect(birthday).toHaveCount(0);
		await form(page)
			.getByRole('button', { name: `Remove ${who.name}` })
			.click();
		await person(page).press('Escape');
		await pickPerson(person(page), 'Noah Brunner');
		await form(page).getByText('Birthday', { exact: true }).click();
		await expect(birthday).toBeChecked();
		// The next person has no birthday, so the choice falls back.
		await form(page).getByRole('button', { name: 'Remove Noah Brunner' }).click();
		await person(page).press('Escape');
		await pickPerson(person(page), who.name);
		await expect(form(page).getByRole('radio', { name: 'Any time' })).toBeChecked();
		await form(page)
			.getByRole('button', { name: `Remove ${who.name}` })
			.click();
		await person(page).press('Escape');
		await pickPerson(person(page), 'Noah Brunner');
		await expect(birthday).toBeChecked();
		const sent = page.waitForRequest((request) => request.url().endsWith('?/addGift'));
		await page.route('**/*?/addGift', (route) => route.abort());
		await form(page).getByLabel('What?').fill('A kite');
		await form(page).getByRole('button', { name: 'Save idea' }).click();
		expect((await sent).postData()).toContain('whenKind=at_age&whenAge=33');
	});

	test('waits, shows a refusal and keeps the form filled', async ({ page }) => {
		await signIn(page);
		const who = await addOwnPerson(page);
		await openHome(page);
		await chip(page, 'Gift idea').click();
		await pickPerson(person(page), who.name);
		const title = `Lamp ${letters()}`;
		await form(page).getByLabel('What?').fill(title);
		const save = form(page).getByRole('button', { name: 'Save idea' });

		let answer: (() => void) | undefined;
		const held = new Promise<void>((release) => (answer = release));
		let requests = 0;
		await page.route('**/*?/addGift', async (route) => {
			requests++;
			await held;
			await route.fulfill({
				json: { type: 'failure', status: 400, data: '[{"giftError":1},"Not this one."]' }
			});
		});
		await save.click();
		await expect(save).toBeDisabled();
		await expect(save).toHaveAttribute('aria-busy', 'true');
		const cancel = form(page).getByRole('button', { name: 'Cancel' });
		await expect(cancel).toBeDisabled();
		await form(page).getByLabel('What?').press('Enter');
		answer?.();
		await expect(form(page).getByRole('alert')).toHaveText('Not this one.');
		await expect(form(page).getByLabel('What?')).toHaveValue(title);
		await expect(save).toBeEnabled();
		await expect(cancel).toBeEnabled();
		expect(requests).toBe(1);

		await page.unroute('**/*?/addGift');
		await page.route('**/*?/addGift', (route) => route.abort());
		await save.click();
		await expect(form(page).getByRole('alert')).toHaveText('Could not save the gift.');

		// A session that ran out keeps the form and says it was not saved.
		await page.unroute('**/*?/addGift');
		await page.route('**/*?/addGift', (route) =>
			route.fulfill({ json: { type: 'redirect', status: 303, location: '/login' } })
		);
		await save.click();
		await expect(page.getByTestId('toast-notice')).toHaveText(SIGNED_OUT);
		await expect(form(page).getByRole('alert')).toHaveText('Could not save the gift.');
		await expect(form(page).getByLabel('What?')).toHaveValue(title);
		expect(new URL(page.url()).pathname).toBe('/');
		await expect(toast(page, `Idea noted for ${who.first}`)).toHaveCount(0);
	});

	test('shows the server’s refusal and keeps the person form filled', async ({ page }) => {
		await signIn(page);
		await openHome(page);
		await chip(page, 'New person').click();
		await firstName(page).fill('Ada');
		await form(page).getByLabel('Last name').fill('Lakeside');
		await page.route('**/contacts/new', (route) =>
			route.fulfill({
				json: { type: 'failure', status: 400, data: '[{"error":1},"That name is too long."]' }
			})
		);
		await addIt(page).click();
		await expect(form(page).getByRole('alert')).toHaveText('That name is too long.');
		await expect(firstName(page)).toHaveValue('Ada');
		await expect(addIt(page)).toBeEnabled();

		await page.unroute('**/contacts/new');
		await page.route('**/contacts/new', (route) => route.abort());
		await addIt(page).click();
		await expect(form(page).getByRole('alert')).toHaveText('Could not add the person.');

		// A session that ran out keeps the form and says it was not saved.
		await page.unroute('**/contacts/new');
		await page.route('**/contacts/new', (route) =>
			route.fulfill({ json: { type: 'redirect', status: 303, location: '/login' } })
		);
		await addIt(page).click();
		await expect(page.getByTestId('toast-notice')).toHaveText(SIGNED_OUT);
		await expect(form(page).getByRole('alert')).toHaveText('Could not add the person.');
		await expect(firstName(page)).toHaveValue('Ada');
		expect(new URL(page.url()).pathname).toBe('/');
		await expect(toast(page, 'Added: Ada')).toHaveCount(0);
	});

	test('leaves the typed text behind when a person is added from another’s page', async ({
		page
	}) => {
		await signIn(page);
		const who = await addOwnPerson(page);
		await appReady(page);
		await page
			.getByTestId('identity-actions')
			.getByRole('link', { name: 'Write a moment' })
			.click();
		await chip(page, 'New person').click();
		await expect(form(page).getByText(NOT_SAVED)).toHaveCount(0);
		await form(page).getByRole('button', { name: 'Cancel' }).click();
		await page.locator('[data-moment-body]').fill(SENTENCE);
		await chip(page, 'New person').click();
		await expect(form(page).getByText(NOT_SAVED)).toBeVisible();
		const first = `Nova${letters()}`;
		await firstName(page).fill(first);
		await form(page).getByLabel('One line about them').fill(`a friend of ${who.first}`);
		await addIt(page).click();
		await expect(page.getByRole('heading', { name: first })).toBeVisible();
		await expect(page.getByTestId('quick-form')).toHaveCount(0);
		// The new person's page starts afresh: neither the text nor the page it was written on.
		await expect(page.locator('[data-moment-body]')).toHaveCount(0);
		await page
			.getByTestId('identity-actions')
			.getByRole('link', { name: 'Write a moment' })
			.click();
		await expect(page.locator('[data-moment-body]')).toHaveValue('');
		await page.locator('[data-moment-body]').fill(SENTENCE);
		await page.getByTestId('composer-save').click();
		await expect(page.getByRole('paragraph').filter({ hasText: SENTENCE })).toBeVisible();
	});

	test('says it needs a connection while Stella is out of reach', async ({ page }) => {
		await signIn(page);
		await openHome(page);
		await field(page).fill(SENTENCE);
		for (const [open, save] of [
			['Gift idea', 'Save idea'],
			['To-do', 'Save to-do'],
			['New person', 'Add person']
		] as const) {
			await chip(page, open).click();
			await reportReach(page, false);
			await expect(form(page).getByRole('button', { name: save })).toBeDisabled();
			await expect(form(page)).toContainText(
				'This form needs a connection. What you typed stays here.'
			);
			await reportReach(page, true);
			await expect(form(page).getByRole('button', { name: save })).toBeEnabled();
			await form(page).getByRole('button', { name: 'Cancel' }).click();
		}
		await expect(field(page)).toHaveValue(SENTENCE);
	});
});

test.describe('without script', () => {
	test.use({ javaScriptEnabled: false });

	test('offers no row of forms under the field', async ({ page }) => {
		await page.goto('/');
		await expect(field(page)).toBeVisible();
		await expect(page.getByTestId('quick-forms')).toHaveCount(0);
	});
});

test.describe('German', () => {
	const choose = async (page: Page, language: string, heading: RegExp) => {
		await page.goto('/settings');
		await page.getByRole('button', { name: language }).click();
		await expect(page.getByRole('heading', { name: heading })).toBeVisible();
	};

	test.afterEach(async ({ page, context }) => {
		await choose(page, 'English', /^Settings$/);
		await context.clearCookies({ name: LOCALE_COOKIE });
	});

	test('the person form fits at phone sizes', async ({ page }) => {
		await signIn(page);
		await choose(page, 'Deutsch', /^Einstellungen$/);
		await page.setViewportSize(PHONE);
		await page.goto('/?compose');
		await page.getByTestId('quick-forms').getByRole('button', { name: 'Neue Person' }).click();
		await form(page).getByRole('button', { name: 'Person hinzufügen' }).click();
		await expect(form(page).getByRole('alert')).toHaveText('Ein Vorname wird gebraucht.');
		await atPhoneLooks(page, async () => {
			await expect(form(page).getByRole('button', { name: 'Person hinzufügen' })).toBeInViewport({
				ratio: 1
			});
		});
	});

	test('both forms fit at phone sizes', async ({ page }) => {
		await signIn(page);
		await choose(page, 'Deutsch', /^Einstellungen$/);
		await page.setViewportSize(PHONE);
		await page.goto('/?compose');
		const chips: Locator = page.getByTestId('quick-forms');
		await expect(chips).toContainText('Oder nimm ein Formular:');
		for (const [open, save] of [
			['Geschenkidee', 'Idee speichern'],
			['Todo', 'Todo speichern']
		] as const) {
			await chips.getByRole('button', { name: open }).click();
			await form(page).getByRole('button', { name: save }).click();
			await expect(form(page).getByRole('alert')).toBeVisible();
			await atPhoneLooks(page, async () => {
				await expect(form(page).getByRole('button', { name: save })).toBeInViewport();
			});
			await form(page).getByRole('button', { name: 'Abbrechen' }).click();
		}
	});
});
