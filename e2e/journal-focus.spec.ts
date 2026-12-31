import { readFileSync } from 'node:fs';
import { expect, FIXED_NOW, test, type Locator, type Page } from './test';
import { addPerson, identityRow, signIn } from './app';
import {
	editor,
	follow,
	holdClock,
	onNewPerson,
	runLetters,
	saveInStory,
	story,
	toast
} from './moment-toast';
import { expectFitsWidth, FITTED_SIZES, PHONE_SIZES, SCHEMES } from './width';

// *Focus*, the moment form over the full window (docs/dev/02 §2.20, docs/dev/05 §5.7).

test.use({ shiftedDate: false });

const PICTURE = {
	name: 'a.png',
	mimeType: 'image/png',
	buffer: readFileSync('e2e/fixtures/monica-photos/photos/ottilie-avatar.png')
};
const LONG = Array.from({ length: 60 }, (_, line) => `Line ${line + 1} of a long day`).join('\n');

const form = (page: Page) => page.locator('form[action="?/save"]');
const text = (scope: Locator) => scope.getByRole('textbox', { name: 'Moment', exact: true });
const bar = (scope: Locator) => scope.getByTestId('moment-bar');
const top = (scope: Locator) => scope.getByTestId('focus-top');
const write = (page: Page) => page.getByRole('button', { name: 'Write a moment' });
const full = (page: Page) => page.locator('dialog[data-testid="focus-dialog"]:modal');
const enter = (scope: Locator) => scope.getByRole('button', { name: 'Focus', exact: true });
const leave = (scope: Locator) => scope.getByRole('button', { name: 'Leave Focus' });
const card = (page: Page, says: string) => page.locator('main article', { hasText: says });

const caret = (field: Locator) =>
	field.evaluate((el) => (el instanceof HTMLTextAreaElement ? el.selectionStart : -1));

const box = async (of: Locator) => {
	const drawn = await of.boundingBox();
	if (!drawn) throw new Error('not drawn');
	return { ...drawn, bottom: drawn.y + drawn.height, right: drawn.x + drawn.width };
};

/** The filled buttons in the full window, by what they say. */
const primaries = (scope: Locator) =>
	scope
		.locator('.btn.primary')
		.filter({ visible: true })
		.allInnerTexts()
		.then((said) => said.map((words) => words.trim().split('\n')[0]));

async function composeOnNewPerson(page: Page): Promise<Locator> {
	await onNewPerson(page);
	await follow(page.getByRole('link', { name: 'Open journal' }));
	await expect(page).toHaveURL(/\/journal$/);
	await write(page).click();
	await expect(text(form(page))).toBeFocused();
	return form(page);
}

/** Where the bottom of the line with the cursor stands on the screen, for a text of unwrapped lines. */
const lineBottom = (field: Locator) =>
	field.evaluate((el) => {
		if (!(el instanceof HTMLTextAreaElement)) throw new Error('no text field');
		const style = getComputedStyle(el);
		const lines = el.value.slice(0, el.selectionStart).split('\n').length;
		const { top: from } = el.getBoundingClientRect();
		return from + parseFloat(style.paddingTop) + lines * parseFloat(style.lineHeight);
	});

test.beforeEach(async ({ page }) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
});

test('text, caret and undo history stay the same through Focus and back', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	await expect(full(page)).toHaveCount(0);
	const field = text(open);
	await field.pressSequentially('Hello world');
	await field.press('Home');
	for (let step = 0; step < 'Hello'.length; step++) await field.press('ArrowRight');
	const before = await field.elementHandle();

	await enter(open).click();
	await expect(full(page)).toBeVisible();
	await expect(field).toBeFocused();
	expect(await caret(field)).toBe(5);
	await expect(enter(open)).toHaveCount(0);
	await expect(open.getByRole('button', { name: 'Cancel' })).toHaveCount(0);
	await field.pressSequentially(', dear');
	await expect(field).toHaveValue('Hello, dear world');

	await leave(open).click();
	await expect(full(page)).toHaveCount(0);
	await expect(field).toBeFocused();
	expect(await caret(field)).toBe('Hello, dear'.length);
	await expect(enter(open)).toBeVisible();
	expect(await field.evaluate((el, was) => el === was, before)).toBe(true);
	await expect(toast(page)).toHaveCount(0);

	// The browser's own history reaches back past both switches; it undoes at most a letter at a time.
	for (let step = 0; step < 'Hello, dear world'.length; step++) await field.press('Control+z');
	await expect(field).toHaveValue('');
});

test('Focus keeps its icon and its word here, at the right above the text', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	const button = enter(open);
	await expect(button).toHaveText('Focus');
	await expect(button).toHaveAttribute('title', 'Focus (⌘/Ctrl + Shift + Enter)');
	expect(await button.getAttribute('aria-label')).toBeNull();
	const drawn = await box(button.locator('svg'));
	expect([drawn.width, drawn.height]).toEqual([14, 14]);
	const [around, field] = [await box(button), await box(text(open))];
	expect(around.height).toBe(32);
	expect(around.bottom).toBeLessThanOrEqual(field.y);
	expect(Math.abs(around.right - field.right)).toBeLessThanOrEqual(1);
});

test('Escape closes a list or a menu first, then Focus, and keeps the text', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	const field = text(open);
	await field.press('Control+Shift+Enter');
	await expect(full(page)).toBeVisible();
	await expect(field).toBeFocused();

	for (const [typed, list] of [
		['Up with @Le', 'mention-picker'],
		[' to #Hu', 'tag-picker']
	] as const) {
		await field.pressSequentially(typed);
		await expect(page.getByTestId(list)).toBeVisible();
		await field.press('Escape');
		await expect(page.getByTestId(list)).toHaveCount(0);
		await expect(full(page)).toBeVisible();
	}

	await open.getByRole('button', { name: /^Day:/ }).click();
	await expect(page.getByRole('menu')).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('menu')).toHaveCount(0);
	await expect(full(page)).toBeVisible();

	await page.keyboard.press('Escape');
	await expect(full(page)).toHaveCount(0);
	await expect(field).toHaveValue('Up with @Le to #Hu');
	await expect(field).toBeFocused();
	await expect(toast(page)).toHaveCount(0);
	// In its place in the page it is no key of the form's.
	await field.press('Escape');
	await expect(field).toHaveValue('Up with @Le to #Hu');
});

test('the keys fill the window over an open list without picking from it', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	const field = text(open);
	await field.pressSequentially('Up with @Le');
	await expect(page.getByTestId('mention-picker')).toBeVisible();
	await field.press('Meta+Shift+Enter');
	await expect(full(page)).toBeVisible();
	await expect(page.getByTestId('mention-picker')).toHaveCount(0);
	await expect(field).toHaveValue('Up with @Le');
	await field.press('Control+Shift+Enter');
	await expect(full(page)).toHaveCount(0);
	await expect(field).toHaveValue('Up with @Le');
});

test('a phone’s Back leaves Focus, a file dialog put away does not', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	await text(open).fill('Across the garden');
	await enter(open).click();
	await open
		.locator('input[type="file"]')
		.first()
		.evaluate((el) => el.dispatchEvent(new Event('cancel', { bubbles: true })));
	await text(open).pressSequentially('!');
	await expect(full(page)).toBeVisible();
	// What the system's Back asks of a modal dialog.
	await full(page).evaluate((el) => el instanceof HTMLDialogElement && el.requestClose());
	await expect(full(page)).toHaveCount(0);
	await expect(text(open)).toHaveValue('Across the garden!');
	await expect(text(open)).toBeFocused();
});

test('photos are picked in Focus, and Escape closes their menu or the Immich sheet alone', async ({
	page
}) => {
	const open = await composeOnNewPerson(page);
	await enter(open).click();
	const add = open.getByRole('button', { name: 'Add photos' });
	await add.click();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('menu')).toHaveCount(0);
	await expect(full(page)).toBeVisible();

	await add.click();
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('menuitem', { name: 'From this device' }).click();
	await (await chooser).setFiles([PICTURE]);
	await expect(open.getByTestId('picked-photo')).toBeInViewport({ ratio: 1 });

	await add.click();
	await page.getByRole('menuitem', { name: 'From Immich' }).click();
	const sheet = page.getByTestId('immich-library');
	await expect(sheet).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
	await expect(full(page)).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(full(page)).toHaveCount(0);
	await expect(open.getByTestId('picked-photo')).toHaveCount(1);
});

test('saves a new moment from Focus and goes back to the journal', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	await enter(open).click();
	await text(open).pressSequentially('Across the garden');
	expect(await primaries(full(page))).toEqual(['Save moment']);
	await top(open).getByRole('button', { name: 'Save moment' }).click();
	await expect(open).toHaveCount(0);
	await expect(full(page)).toHaveCount(0);
	await expect(card(page, 'Across the garden')).toBeVisible();
	await expect(write(page)).toBeFocused();
	// The next one starts in its place in the page.
	await write(page).click();
	await expect(text(open)).toBeFocused();
	await expect(full(page)).toHaveCount(0);
});

test('an edit in Activity has Focus too, with a refusal shown in it; a note has none', async ({
	page
}) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Alt ${letters}`);
	await page.locator('#section-notes').getByRole('button', { name: 'Add note' }).click();
	await expect(page.getByRole('textbox', { name: 'Note' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Focus', exact: true })).toHaveCount(0);

	await story(page, `Alt ${letters}`).getByRole('button', { name: 'Edit moment' }).click();
	const open = editor(page);
	await expect(full(page)).toHaveCount(0);
	await enter(open).click();
	await expect(full(page)).toBeVisible();
	await expect(open.getByTestId('fixed-day')).toBeVisible();
	await text(open).fill('   ');
	await top(open).getByRole('button', { name: 'Save changes' }).click();
	const refusal = bar(open).getByRole('alert');
	await expect(refusal).toHaveText('Please write something before saving.');
	await expect(refusal).toBeInViewport({ ratio: 1 });
	await expect(full(page)).toBeVisible();

	await text(open).fill(`Neu ${letters}`);
	expect(await primaries(full(page))).toEqual(['Save changes']);
	await top(open).getByRole('button', { name: 'Save changes' }).click();
	await expect(open).toHaveCount(0);
	await expect(full(page)).toHaveCount(0);
	await expect(story(page, `Neu ${letters}`)).toBeVisible();
});

test('asks which namesake is meant in Focus, and Save waits for the answer', async ({ page }) => {
	const name = `Ruedi${runLetters()}`;
	for (let namesake = 0; namesake < 2; namesake++) await addPerson(page, name, 'Amstutz');
	const open = await composeOnNewPerson(page);
	await enter(open).click();
	const field = text(open);
	await field.pressSequentially(`Coffee with @${name}Amstutz `);
	const asked = bar(open).getByTestId('which-namesake');
	await expect(asked).toBeInViewport({ ratio: 1 });
	await expect(top(open).getByRole('button', { name: 'Save moment' })).toBeDisabled();
	await field.press('Backspace');
	await page.getByTestId('mention-picker').getByRole('option').first().click();
	await expect(asked).toHaveCount(0);
	await expect(top(open).getByRole('button', { name: 'Save moment' })).toBeEnabled();
});

test('the bar types @ and #, which open their lists and can be undone', async ({ page }) => {
	const open = await composeOnNewPerson(page);
	await expect(open.getByRole('button', { name: 'Mention a person' })).toHaveCount(0);
	await enter(open).click();
	const field = text(open);
	await field.pressSequentially('Up');
	await open.getByRole('button', { name: 'Mention a person' }).click();
	await expect(field).toBeFocused();
	await expect(field).toHaveValue('Up @');
	await expect(page.getByTestId('mention-picker')).toBeVisible();
	// Pressed again it opens the list again and types no second sign.
	await field.press('Escape');
	await expect(page.getByTestId('mention-picker')).toHaveCount(0);
	await open.getByRole('button', { name: 'Mention a person' }).click();
	await expect(page.getByTestId('mention-picker')).toBeVisible();
	await expect(field).toHaveValue('Up @');
	await field.press('Control+z');
	await expect(field).toHaveValue('Up');

	await open.getByRole('button', { name: 'Add a tag' }).click();
	await expect(field).toHaveValue('Up #');
	await field.pressSequentially('Hu');
	await expect(page.getByTestId('tag-picker')).toBeVisible();
	// A selection is written after, never over.
	await field.press('Control+a');
	await open.getByRole('button', { name: 'Mention a person' }).click();
	await expect(field).toHaveValue('Up #Hu @');
});

test('the notice of a session that ended stands below Leave and Save', async ({ page }) => {
	const letters = await onNewPerson(page);
	await saveInStory(page, `Alt ${letters}`);
	const slot = await identityRow(page, page.locator('[data-fact="job"][data-slot]'));
	await slot.getByRole('button', { name: 'Add job' }).click();
	const job = page.getByTestId('identity-facts').getByTestId('job-editor');
	await job.getByLabel('Job title').fill('Glockengiesserin');
	await page.context().clearCookies();
	await job.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByTestId('toast-notice').filter({ hasText: 'Not saved' })).toBeVisible();

	await story(page, `Alt ${letters}`).getByRole('button', { name: 'Edit moment' }).click();
	const open = editor(page);
	await enter(open).click();
	const notices = full(page).getByTestId('toasts');
	await expect(notices).toContainText('Not saved');
	expect((await box(notices)).y).toBeGreaterThanOrEqual((await box(top(open))).bottom);
});

const LOOKS = [
	{ name: 'a phone', viewport: { width: 400, height: 860 }, touch: true },
	{ name: 'a tablet', viewport: { width: 744, height: 1133 }, touch: true },
	{ name: 'a computer', viewport: { width: 1280, height: 800 }, touch: false }
] as const;

for (const look of LOOKS) {
	test.describe(`on ${look.name}`, () => {
		test.use({ viewport: look.viewport, hasTouch: look.touch, isMobile: look.touch });
		const { width, height } = look.viewport;

		test('fills the window: Leave and Save on top, the column, the bar at the foot', async ({
			page
		}) => {
			const open = await composeOnNewPerson(page);
			await enter(open).click();
			expect(await box(full(page))).toMatchObject({ x: 0, y: 0, width, height });
			const field = text(open);
			expect((await box(field)).width).toBe(Math.min(576, width - 32));
			expect(
				await field.evaluate((el) => {
					const { fontSize, lineHeight, outlineStyle } = getComputedStyle(el);
					return [parseFloat(fontSize), parseFloat(lineHeight), outlineStyle];
				})
			).toEqual([19, 30.4, 'none']);
			// At the foot with an empty text already, and with one longer than the window.
			for (const written of ['', LONG]) {
				await field.fill(written);
				await expect
					.poll(async () => Math.abs((await box(bar(open))).bottom - height))
					.toBeLessThanOrEqual(1);
				expect((await box(top(open))).y).toBe(0);
				for (const button of [leave(open), open.getByRole('button', { name: 'Save moment' })])
					await expect(button).toBeInViewport({ ratio: 1 });
			}
		});

		test('a screen shortened by a keyboard keeps Leave, Save and the line being written', async ({
			page
		}) => {
			const open = await composeOnNewPerson(page);
			await enter(open).click();
			const field = text(open);
			await field.fill(LONG);
			await field.press('Control+End');
			await page.setViewportSize({ width, height: 420 });
			await expect.poll(async () => (await box(full(page))).height).toBe(420);
			await expect(leave(open)).toBeInViewport({ ratio: 1 });
			await expect(open.getByRole('button', { name: 'Save moment' })).toBeInViewport({ ratio: 1 });
			await expect
				.poll(async () => (await lineBottom(field)) - (await box(bar(open))).y)
				.toBeLessThanOrEqual(1);
			expect(await lineBottom(field)).toBeGreaterThan((await box(top(open))).bottom);
		});

		test('the page behind keeps its place', async ({ page }) => {
			const open = await composeOnNewPerson(page);
			await text(open).fill(LONG);
			const place = () => page.locator('#content').evaluate((el) => el.scrollTop);
			await text(open).press('Control+End');
			const before = await place();
			expect(before).toBeGreaterThan(300);
			// The keys, as reaching for the button would scroll the page.
			await text(open).press('Control+Shift+Enter');
			await expect(full(page)).toBeVisible();
			await expect(text(open)).toBeFocused();
			expect(await place()).toBe(before);
			await text(open).press('Escape');
			await expect(full(page)).toHaveCount(0);
			await expect(text(open)).toBeFocused();
			expect(await place()).toBe(before);
		});

		test('no label moves a button', async ({ page }) => {
			const open = await composeOnNewPerson(page);
			await text(open).fill('Across the garden');
			await enter(open).click();
			const save = top(open).locator('.btn').last();
			const places = async () => [
				await box(leave(open)),
				await box(save),
				await box(text(open)),
				await box(open.getByRole('button', { name: 'Mention a person' }))
			];
			const before = await places();
			await open.getByRole('switch', { name: 'Share with household' }).uncheck({ force: true });
			expect(await places()).toEqual(before);

			let letGo = () => {};
			const held = new Promise<void>((resolve) => (letGo = resolve));
			await page.route('**/api/commands', async (route) => {
				await held;
				await route.continue();
			});
			await save.click();
			await expect(open.getByRole('button', { name: 'Saving…' })).toBeDisabled();
			expect(await places()).toEqual(before);
			letGo();
			await expect(open).toHaveCount(0);
		});
	});
}

for (const [motion, runs] of [
	['no-preference', [200]],
	['reduce', []]
] as const) {
	test(`fades in both ways with motion set to ${motion}`, async ({ page }) => {
		const open = await composeOnNewPerson(page);
		await page.emulateMedia({ reducedMotion: motion });
		// Records each animation the dialog starts, as one that has ended leaves no trace.
		await page.getByTestId('focus-dialog').evaluate((el) => {
			const started: unknown[] = [];
			const animate = el.animate.bind(el);
			el.animate = (frames, options) => {
				started.push(typeof options === 'object' ? options.duration : options);
				el.dataset.started = JSON.stringify(started);
				return animate(frames, options);
			};
			el.dataset.started = '[]';
		});
		const started = async () =>
			JSON.parse((await page.getByTestId('focus-dialog').getAttribute('data-started')) ?? '');
		await enter(open).click();
		await expect(full(page)).toBeVisible();
		await expect(text(open)).toBeFocused();
		expect(await started()).toEqual([...runs]);
		await leave(open).click();
		await expect(full(page)).toHaveCount(0);
		await expect(text(open)).toBeFocused();
		expect(await started()).toEqual([...runs, ...runs]);
	});
}

const LANGUAGES = [
	{
		language: 'English',
		settled: /^Settings$/,
		edit: 'Edit moment',
		write: 'Write a moment',
		focus: 'Focus',
		leave: 'Leave Focus'
	},
	{
		language: 'Deutsch',
		settled: /^Einstellungen$/,
		edit: 'Moment bearbeiten',
		write: 'Moment festhalten',
		focus: 'Fokus',
		leave: 'Fokus verlassen'
	}
] as const;

test('the open list stays within its field before the page hears of a resize', async ({ page }) => {
	// Added before the app's own listeners, so none of them ever runs.
	await page.addInitScript(() =>
		window.addEventListener('resize', (event) => event.stopImmediatePropagation(), true)
	);
	const [narrow, , wide] = FITTED_SIZES;
	await page.setViewportSize(wide);
	await addPerson(page, 'Undine', `Breitenmoser${runLetters()}`);
	await page.goto(`${page.url().replace(/[?#].*$/, '')}/journal`);
	await write(page).click();
	await enter(form(page)).click();
	await expect(full(page)).toBeVisible();
	await text(form(page)).pressSequentially('Up the whole long hill to the hut with @Le');
	const list = page.getByTestId('mention-picker');
	await expect(list).toBeVisible();
	const before = await box(list);
	expect(before.width).toBe(320);
	expect(before.right).toBeGreaterThan(narrow.width);

	// The smallest phone's field is narrower than the list gets.
	for (const size of [narrow, PHONE_SIZES[0]]) {
		await page.setViewportSize(size);
		await expectFitsWidth(page);
		const [field, after] = [await box(text(form(page))), await box(list)];
		expect(after.width).toBeCloseTo(Math.min(320, field.width), 0);
		expect(after.right).toBeCloseTo(field.right, 0);
	}
});

test.describe('every size in both schemes', () => {
	const choose = async (page: Page, language: string, settled: RegExp) => {
		await page.goto('/settings');
		await page.getByRole('button', { name: language }).click();
		await expect(page.getByRole('heading', { name: settled })).toBeVisible();
	};
	// The choice is stored in the profile, so it would reach every spec that runs after this one.
	test.afterEach(({ page }) => choose(page, 'English', /^Settings$/));

	for (const spoken of LANGUAGES) {
		test(`fits, new and edited, with a list open, in ${spoken.language}`, async ({ page }) => {
			const says = `Alt in Breiten ${runLetters()}`;
			await addPerson(page, 'Undine', `Breitenmoser-Hinterschwepfinger${runLetters()}`);
			await holdClock(page);
			await saveInStory(page, says);
			const person = page.url().replace(/[?#].*$/, '');
			await choose(page, spoken.language, spoken.settled);
			const everyLook = async () => {
				await expect(full(page)).toBeVisible();
				for (const size of [
					...FITTED_SIZES,
					{ width: 400, height: 860 },
					{ width: 744, height: 1133 },
					{ width: 1280, height: 800 }
				]) {
					for (const scheme of SCHEMES) {
						await page.setViewportSize(size);
						await page.emulateMedia({ colorScheme: scheme });
						await expectFitsWidth(page);
						const inside = await full(page).evaluate((el) => {
							const boxes = [el, ...el.querySelectorAll('[class*="overflow-y-auto"]')];
							return Math.max(...boxes.map((part) => part.scrollWidth - part.clientWidth));
						});
						expect(inside, `sideways in Focus at ${size.width} px`).toBeLessThanOrEqual(0);
						const [out, save] = [
							await box(full(page).getByRole('button', { name: spoken.leave })),
							await box(full(page).getByTestId('focus-top').locator('.btn').last())
						];
						expect(out.right).toBeLessThanOrEqual(save.x);
					}
				}
			};
			await page.goto(`${person}/journal`);
			await page.locator('main').getByRole('button', { name: spoken.write }).click();
			await form(page).getByRole('button', { name: spoken.focus, exact: true }).click();
			await text(form(page)).pressSequentially('Up the whole long hill to the hut with @Le');
			await expect(page.getByTestId('mention-picker')).toBeVisible();
			await everyLook();

			await page.goto(person);
			await story(page, says).getByRole('button', { name: spoken.edit }).click();
			await editor(page).getByRole('button', { name: spoken.focus, exact: true }).click();
			await everyLook();
		});
	}
});
