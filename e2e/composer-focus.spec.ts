import { DEMO_TOO_SLOW_CUE } from '../src/lib/server/assistant/demo-model';
import { expect, test, type Locator, type Page } from './test';
import { addPerson, appReady, mention, mentionNew, signIn } from './app';
import { runLetters, story, storyField, toast } from './moment-toast';
import { expectFitsWidth, SCHEMES } from './width';

// The moment composer on Home and on a person's page (docs/dev/02 §2.22.1, docs/dev/05 §5.7): the field grows with its text and *Focus* fills the window, the assistant (§2.28.1) included.

const LONG = Array.from({ length: 60 }, (_, line) => `Line ${line + 1} of a long day`).join('\n');

/** A 1×1 PNG, enough for the form to take. */
const DOT_PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
	'base64'
);

const full = (page: Page) => page.locator('dialog[data-testid="focus-dialog"]:modal');
const field = (page: Page) => page.locator('[data-moment-body]');
const form = (page: Page) => page.locator('form', { has: field(page) });
const bar = (page: Page) => page.getByTestId('composer-bar');
const top = (page: Page) => page.getByTestId('focus-top');
const enter = (page: Page) => form(page).getByRole('button', { name: 'Focus', exact: true });
const leave = (page: Page) => page.getByRole('button', { name: 'Leave Focus' });
const save = (page: Page) => form(page).getByTestId('composer-save');
const proposals = (page: Page) => page.getByTestId('composer-proposals');

const caret = (page: Page) =>
	field(page).evaluate((el) => (el instanceof HTMLTextAreaElement ? el.selectionStart : -1));

const box = async (of: Locator) => {
	const drawn = await of.boundingBox();
	if (!drawn) throw new Error('not drawn');
	return { ...drawn, bottom: drawn.y + drawn.height, right: drawn.x + drawn.width };
};

/** How much of the field's text its own box hides; anything above 0 is an inner scroll. */
const hidden = (page: Page) => field(page).evaluate((el) => el.scrollHeight - el.clientHeight);

/** The filled buttons in the full window, by what they say. */
const primaries = (page: Page) =>
	full(page)
		.locator('.btn.primary')
		.filter({ visible: true })
		.allInnerTexts()
		.then((said) => said.map((words) => words.trim().split('\n')[0]));

/** A person of this case alone, and their page's address. */
async function ownPerson(page: Page): Promise<{ first: string; url: string }> {
	const first = `Quill${runLetters()}`;
	await addPerson(page, first, `Focus${runLetters()}`);
	return { first, url: page.url() };
}

const PLACES = [
	{
		name: 'Home',
		open: async (page: Page) => {
			const { first, url } = await ownPerson(page);
			await page.goto('/');
			await appReady(page);
			await mention(page, first, new RegExp(`^${first} Focus`));
			return url;
		}
	},
	{
		name: 'a person’s page',
		open: async (page: Page) => {
			const { url } = await ownPerson(page);
			await page
				.getByTestId('identity-actions')
				.getByRole('link', { name: 'Write a moment' })
				.click();
			await expect(storyField(page)).toBeFocused();
			return url;
		}
	}
] as const;

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

for (const place of PLACES) {
	test.describe(`on ${place.name}`, () => {
		test('the field grows with its text and shrinks again, and its bar stays in reach', async ({
			page
		}) => {
			await place.open(page);
			const before = (await box(field(page))).height;
			await field(page).fill(LONG);
			await expect.poll(async () => (await box(field(page))).height).toBeGreaterThan(60 * 20);
			expect(await hidden(page)).toBeLessThanOrEqual(0);
			// The line being written shows above the bar, which sticks to the foot of the window.
			await field(page).press('Control+End');
			await field(page).pressSequentially('!');
			await expect(save(page)).toBeInViewport({ ratio: 1 });
			await expect
				.poll(async () => (await box(field(page))).bottom - (await box(bar(page))).y)
				.toBeLessThanOrEqual(1);
			await field(page).press('Control+Home');
			await expect(save(page)).toBeInViewport({ ratio: 1 });
			await field(page).fill('Short');
			await expect.poll(async () => (await box(field(page))).height).toBeLessThanOrEqual(before);
		});

		test('text, caret and undo history stay the same through Focus and back', async ({ page }) => {
			await place.open(page);
			await expect(full(page)).toHaveCount(0);
			await field(page).fill('');
			await field(page).pressSequentially('Hello world');
			await field(page).press('Home');
			for (let step = 0; step < 'Hello'.length; step++) await field(page).press('ArrowRight');
			const element = await field(page).elementHandle();

			await enter(page).click();
			await expect(full(page)).toBeVisible();
			await expect(field(page)).toBeFocused();
			expect(await caret(page)).toBe(5);
			await expect(enter(page)).toHaveCount(0);
			await expect(form(page).getByRole('button', { name: 'Cancel' })).toHaveCount(0);
			await field(page).pressSequentially(', dear');
			await expect(field(page)).toHaveValue('Hello, dear world');

			await leave(page).click();
			await expect(full(page)).toHaveCount(0);
			await expect(field(page)).toBeFocused();
			expect(await caret(page)).toBe('Hello, dear'.length);
			expect(await field(page).evaluate((el, was) => el === was, element)).toBe(true);
			await expect(toast(page)).toHaveCount(0);

			// The browser's own history reaches back past both switches.
			for (let step = 0; step < 'Hello, dear world'.length; step++)
				await field(page).press('Control+z');
			await expect(field(page)).not.toHaveValue(/dear/);
		});

		test('Escape closes a list or a menu first, then Focus, and keeps the text', async ({
			page
		}) => {
			await place.open(page);
			await field(page).fill('');
			await field(page).press('Control+Shift+Enter');
			await expect(full(page)).toBeVisible();
			await expect(field(page)).toBeFocused();

			for (const [typed, list] of [
				['Up with @Le', page.getByRole('listbox', { name: 'People' })],
				[' to #Hu', page.getByTestId('tag-picker')]
			] as const) {
				await field(page).pressSequentially(typed);
				await expect(list).toBeVisible();
				await field(page).press('Escape');
				await expect(list).toHaveCount(0);
				await expect(full(page)).toBeVisible();
			}
			await form(page).getByRole('button', { name: /^Day:/ }).click();
			await expect(page.getByRole('menu')).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(page.getByRole('menu')).toHaveCount(0);
			await expect(full(page)).toBeVisible();

			// In the text, where Escape in the page would cancel a person's moment.
			await field(page).focus();
			await field(page).press('Escape');
			await expect(full(page)).toHaveCount(0);
			await expect(field(page)).toHaveValue('Up with @Le to #Hu');
			await expect(field(page)).toBeFocused();
			await expect(toast(page)).toHaveCount(0);
		});

		test('the @ and # buttons type their sign, and the list opens at the cursor', async ({
			page
		}) => {
			await place.open(page);
			await enter(page).click();
			await field(page).fill(LONG);
			await field(page).press('Control+End');
			await form(page).getByRole('button', { name: 'Mention a person' }).click();
			await expect(field(page)).toHaveValue(`${LONG} @`);
			await expect(field(page)).toBeFocused();
			const people = page.getByRole('listbox', { name: 'People' });
			await expect(people).toBeInViewport({ ratio: 1 });
			await field(page).press('Escape');
			await field(page).press('Control+z');
			await form(page).getByRole('button', { name: 'Add a tag' }).click();
			await field(page).pressSequentially('Hu');
			await expect(page.getByTestId('tag-picker')).toBeInViewport({ ratio: 1 });
		});

		test('a moment written in Focus is saved, and the page is back', async ({ page }) => {
			const url = await place.open(page);
			const says = `Across the garden ${runLetters()}`;
			await enter(page).click();
			await field(page).pressSequentially(` ${says}`);
			// With nobody but the page's person or the one mentioned, one press is enough.
			await save(page).click();
			await expect(page.getByText('Moment saved', { exact: true }).first()).toBeVisible();
			await expect(full(page)).toHaveCount(0);
			await page.goto(url);
			await expect(story(page, says)).toHaveCount(1);
		});
	});
}

test('saving in Focus with nobody named asks who it is about, and a new person leaves Focus', async ({
	page
}) => {
	await page.goto('/');
	await appReady(page);
	await enter(page).click();
	await field(page).fill('Across the garden');
	await save(page).click();
	const question = page.getByTestId('about-question');
	await expect(question).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(question).toHaveCount(0);
	await expect(full(page)).toBeVisible();

	await save(page).click();
	await question.getByRole('combobox').fill(`Zz${runLetters()}`);
	await question.getByRole('button', { name: 'Add as a new person' }).click();
	await expect(full(page)).toHaveCount(0);
	await expect(page.getByLabel('First name')).toBeVisible();
});

test('the assistant works in Focus: its waiting, its suggestions and the saved list', async ({
	page
}) => {
	const { first, url } = await ownPerson(page);
	const gift = `Fondue-Set ${runLetters()}`;
	const todo = `Rezept schicken ${runLetters()}`;
	let letGo = () => {};
	const held = new Promise<void>((resolve) => (letGo = resolve));
	await page.route(
		(address) => address.search === '?/sortItOut',
		async (route) => {
			await held;
			await route.continue();
		}
	);
	await page.goto('/');
	await appReady(page);
	await enter(page).click();
	await field(page).fill(`${LONG}\n${first} wünscht sich ${gift}. Erinnern: ${todo}.`);
	expect(await primaries(page)).toEqual(['Continue']);
	await top(page).getByTestId('sort-it-out').click();
	// Under a text longer than the window, both are in view without a scroll of the member's.
	await expect(page.getByTestId('sort-status')).toBeInViewport({ ratio: 1 });
	letGo();
	await expect(proposals(page)).toBeVisible();
	await expect(full(page)).toBeVisible();
	const row = proposals(page).locator('[data-proposal="gift"]');
	await expect(row).toBeInViewport({ ratio: 1 });
	await expect(proposals(page).locator('[data-proposal]')).toHaveCount(2);
	expect(await primaries(page)).toEqual(['Save 3 items']);

	// Escape puts a row's editor away, not Focus.
	await row.locator('[data-field="title"] [data-value]').click();
	await page.keyboard.press('Escape');
	await expect(row.locator('[data-field="title"] textarea')).toHaveCount(0);
	await expect(full(page)).toBeVisible();
	// The same suggestions stand in the page, and in Focus again.
	await leave(page).click();
	await expect(full(page)).toHaveCount(0);
	await expect(row).toBeVisible();
	await enter(page).click();
	await proposals(page)
		.getByRole('checkbox', { name: `Save: ${todo}` })
		.uncheck();
	expect(await primaries(page)).toEqual(['Save 2 items']);

	await save(page).click();
	await expect(page.getByTestId('change-result').getByRole('heading')).toHaveText('2 items saved');
	await expect(full(page)).toHaveCount(0);
	await expect(field(page)).toHaveValue('');
	await page.goto(url);
	await expect(page.getByTestId('gift-ideas')).toContainText(gift);
	await expect(page.locator('#section-todos')).not.toContainText(todo);
});

test('waiting, a failed reading and a refused save are in view under a long text, on the page and in Focus', async ({
	page
}) => {
	const { first } = await ownPerson(page);
	await page.goto('/');
	await appReady(page);
	await mention(page, first, new RegExp(`^${first} Focus`));
	await field(page).pressSequentially(' ');
	await field(page).fill(`${await field(page).inputValue()}\n${LONG} ${DEMO_TOO_SLOW_CUE}`);
	const failed = page.getByTestId('sort-failed');
	const refusal = bar(page).getByRole('alert').filter({ hasText: 'Not like this.' });
	await page.route('**/api/commands', async (route) => {
		const { commands }: { commands: { id: string }[] } = route.request().postDataJSON();
		await route.fulfill({
			json: {
				answers: commands.map(({ id }) => ({ id, status: 'refused', reason: 'Not like this.' }))
			}
		});
	});
	for (const isFull of [false, true]) {
		if (isFull) await enter(page).click();
		await expect(full(page)).toHaveCount(isFull ? 1 : 0);
		await field(page).press('Control+End');
		let letGo = () => {};
		const held = new Promise<void>((resolve) => (letGo = resolve));
		await page.route(
			(address) => address.search === '?/sortItOut',
			async (route) => {
				await held;
				await route.continue();
			},
			{ times: 1 }
		);
		await page.getByTestId('sort-it-out').click();
		await expect(page.getByTestId('sort-status')).toBeInViewport({ ratio: 1 });
		await expect(
			page.getByRole('button', { name: 'Stop waiting' }).or(bar(page).getByText('Cancel')).first()
		).toBeInViewport({ ratio: 1 });
		letGo();
		await expect(failed).toBeInViewport({ ratio: 1 });
		await failed.getByRole('button', { name: 'Save as a moment' }).click();
		await expect(refusal).toBeInViewport({ ratio: 1 });
		await expect(full(page)).toHaveCount(isFull ? 1 : 0);
		await expect(field(page)).toHaveValue(new RegExp(DEMO_TOO_SLOW_CUE));
	}
});

test('a moment kept offline in Focus, and one edited there, lead back to the page', async ({
	page,
	context
}) => {
	const { first } = await ownPerson(page);
	await page.goto('/');
	await appReady(page);
	await context.setOffline(true);
	await mention(page, first, new RegExp(`^${first} Focus`));
	await enter(page).click();
	await field(page).pressSequentially(' fed the ducks');
	await save(page).click();
	const kept = page.getByTestId('outbox').locator('article').filter({ hasText: first });
	await expect(kept).toContainText('fed the ducks');
	await expect(full(page)).toHaveCount(0);

	await kept.getByRole('button', { name: 'Edit' }).click();
	await expect(field(page)).toHaveValue(/fed the ducks/);
	await enter(page).click();
	await field(page).fill((await field(page).inputValue()).replace('ducks', 'swans'));
	await save(page).click();
	await expect(kept).toContainText('fed the swans');
	await expect(full(page)).toHaveCount(0);
});

test('suggestions under a long text come into view on the page too', async ({ page }) => {
	// Its own person and gift: a wish noted twice is not saved again.
	const { first } = await ownPerson(page);
	await page.goto('/');
	await appReady(page);
	await field(page).fill(`${LONG}\n${first} wünscht sich Klavier ${runLetters()}.`);
	await page.getByTestId('sort-it-out').click();
	await expect(proposals(page).locator('[data-proposal="gift"]')).toBeInViewport({ ratio: 1 });

	// Saved, the text is gone and the page much shorter: the saved list and the empty field show.
	await save(page).click();
	await expect(page.getByTestId('change-result')).toBeInViewport({ ratio: 1 });
	await expect(field(page)).toHaveValue('');
	await expect(field(page)).toBeInViewport({ ratio: 1 });
});

test('the Tab key never leads under the bar', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 600 });
	const { first } = await ownPerson(page);
	await page.goto('/');
	await appReady(page);
	await field(page).fill(
		`${LONG}\n${first} wünscht sich Klavier ${runLetters()}. Erinnern: Noten ${runLetters()}.`
	);
	await page.getByTestId('sort-it-out').click();
	await expect(proposals(page).locator('[data-proposal]')).toHaveCount(2);
	// Scrolled back a little, so the last of them lies under the bar.
	await expect(proposals(page).locator('[data-proposal]').first()).toBeInViewport({ ratio: 1 });
	await page.locator('#content').evaluate((el) => el.scrollBy({ top: -60, behavior: 'instant' }));
	expect((await box(proposals(page))).bottom).toBeGreaterThan((await box(bar(page))).y);
	await field(page).evaluate((el) => el.focus({ preventScroll: true }));
	const inside = () =>
		proposals(page).evaluate(
			(el) => el !== document.activeElement && el.contains(document.activeElement)
		);
	await page.keyboard.press('Tab');
	await expect.poll(inside).toBe(true);
	let stops = 0;
	for (; await inside(); stops++) {
		const focused = await box(page.locator(':focus'));
		expect(focused.bottom, `stop ${stops}`).toBeLessThanOrEqual((await box(bar(page))).y);
		await page.keyboard.press('Tab');
	}
	// Each of the three rows has its tick box at least.
	expect(stops).toBeGreaterThanOrEqual(3);
});

test('a name two people share is asked about in the bar, on the page and in Focus', async ({
	page
}) => {
	// Nothing but a description tells them apart: a last name would.
	const first = `Quill${runLetters()}`;
	for (const description of ['Hut warden', 'Swims in the lake']) {
		await page.goto('/contacts/new');
		await appReady(page);
		await page.getByLabel('First name').fill(first);
		await page.getByLabel(/^Description/).fill(description);
		await page.getByRole('button', { name: 'Add person' }).click();
		await expect(page.getByRole('heading', { name: first, exact: true })).toBeVisible();
	}
	await page.goto('/');
	await appReady(page);
	await field(page).fill(`${LONG}\nWith @${first} `);
	const question = bar(page).getByText(`@${first} could be 2 people`);
	await expect(question).toBeInViewport({ ratio: 1 });
	await enter(page).click();
	await expect(full(page)).toBeVisible();
	await expect(question).toBeInViewport({ ratio: 1 });
});

test('a window that crosses the phone’s width leaves Focus and keeps the text', async ({
	page
}) => {
	await page.setViewportSize({ width: 744, height: 1133 });
	await page.goto('/?compose');
	await appReady(page);
	for (const width of [1280, 744]) {
		await enter(page).click();
		await expect(full(page)).toBeVisible();
		await field(page).pressSequentially('Across. ');
		const written = await field(page).inputValue();
		await page.setViewportSize({ width, height: 1133 });
		await expect(full(page)).toHaveCount(0);
		await expect(field(page)).toHaveValue(written);
		await expect(field(page)).toBeInViewport({ ratio: 1 });
	}
	await expect(field(page)).toHaveValue('Across. Across. ');
});

test('a moment saved under a long text, on its own, shows the empty field again', async ({
	page
}) => {
	const { first } = await ownPerson(page);
	await page.goto('/');
	await appReady(page);
	await mention(page, first, new RegExp(`^${first} Focus`));
	await field(page).fill(`${await field(page).inputValue()}\n${LONG}`);
	await field(page).press('Control+End');
	await save(page).click();
	await expect(field(page)).toHaveValue('');
	await expect(field(page)).toBeInViewport({ ratio: 1 });
});

test('a person added in the middle of a long text leads back to that line', async ({ page }) => {
	await page.goto('/');
	await appReady(page);
	await field(page).fill(`${LONG}\n${LONG}`);
	await field(page).press('Control+Home');
	await mentionNew(page, `Quill${runLetters()}`);
	await expect(field(page)).toBeFocused();
	// The first line holds the new name, so the field's top edge is where the writing goes on.
	const { y } = await box(field(page));
	expect(y).toBeGreaterThanOrEqual(0);
	expect(y).toBeLessThan(400);
});

test('a tag chosen at the end of a long text leaves its line above the bar', async ({ page }) => {
	const tag = `Fest${runLetters()}mmmmmm`;
	const { first } = await ownPerson(page);
	await page.goto('/');
	await appReady(page);
	await mention(page, first, new RegExp(`^${first} Focus`));
	await field(page).pressSequentially(` #${tag} `);
	await save(page).click();
	await expect(field(page)).toHaveValue('');
	// The last line has room for the typed start of the tag, not for all of it: choosing it wraps the line.
	const heightOf = async (count: number) => {
		await field(page).fill('word '.repeat(count));
		return (await box(field(page))).height;
	};
	const twoLines = await heightOf(1);
	let fits = 1;
	while ((await heightOf(fits + 1)) === twoLines) fits++;
	const words = `${LONG}\n${'word '.repeat(Math.floor(fits / 2) - 2)}`;
	await field(page).fill(words);
	await field(page).press('Control+End');
	await field(page).pressSequentially(`#${tag.slice(0, 6)}`);
	await page.getByTestId('tag-picker').getByRole('option', { name: tag }).click();
	await expect(field(page)).toHaveValue(`${words}#${tag} `);
	await expect
		.poll(async () => (await box(field(page))).bottom - (await box(bar(page))).y)
		.toBeLessThanOrEqual(1);
});

test.describe('in a low window', () => {
	test.use({ hasTouch: true, isMobile: true });

	test('the bar scrolls along with the page', async ({ page }) => {
		await page.setViewportSize({ width: 860, height: 360 });
		await page.goto('/');
		await appReady(page);
		await field(page).fill(LONG);
		await field(page).press('Control+Home');
		await expect(field(page)).toBeInViewport();
		await expect(bar(page)).not.toBeInViewport();
	});

	test('Focus still says why nothing can be saved, but not where it would go', async ({ page }) => {
		const { first } = await ownPerson(page);
		await page.setViewportSize({ width: 740, height: 200 });
		await page.goto('/?compose');
		await appReady(page);
		await enter(page).click();
		await form(page).locator('input[type="file"]').first().setInputFiles({
			name: 'dot.png',
			mimeType: 'image/png',
			buffer: DOT_PNG
		});
		const why = page.getByTestId('save-hint');
		await expect(why).toHaveText('Write what happened first');
		await expect(why).toBeInViewport({ ratio: 1 });
		await field(page).fill(`@${first}`);
		await page.getByRole('option', { name: new RegExp(`^${first} Focus`) }).click();
		await expect(why).toHaveCount(0);
		await expect(form(page).getByText(/^Goes to/)).toHaveCount(0);
		await page.setViewportSize({ width: 740, height: 360 });
		await expect(form(page).getByText(/^Goes to/)).toBeVisible();
	});

	for (const [width, height] of [
		[667, 220],
		[740, 200],
		[860, 200]
	] as const) {
		test(`Focus keeps two lines of text over the keyboard at ${width} × ${height} px`, async ({
			page
		}) => {
			await page.setViewportSize({ width, height });
			await page.goto('/?compose');
			await appReady(page);
			await enter(page).click();
			await field(page).fill(LONG);
			await field(page).press('Control+End');
			const [above, below] = [await box(top(page)), await box(bar(page))];
			expect(below.y - above.bottom).toBeGreaterThanOrEqual(2 * 30.4);
			expect(below.bottom).toBeLessThanOrEqual(height);
			for (const button of [
				save(page),
				form(page).getByRole('button', { name: 'Mention a person' }),
				form(page).getByRole('button', { name: /^Day:/ })
			])
				await expect(button).toBeInViewport({ ratio: 1 });
			// As drawn, so the Tab key follows.
			const mentions = form(page).getByRole('button', { name: 'Mention a person' });
			expect((await box(save(page))).right).toBeLessThanOrEqual((await box(mentions)).x);
		});
	}
});

test.describe('in a phone’s sheet', () => {
	test.use({ viewport: { width: 400, height: 860 }, hasTouch: true, isMobile: true });

	const sheet = (page: Page) => page.getByTestId('compose-sheet');

	test.beforeEach(async ({ page }) => {
		await page.goto('/?compose');
		await appReady(page);
		await expect(sheet(page)).toBeVisible();
	});

	test('the field grows, the sheet scrolls and its bar stays', async ({ page }) => {
		await field(page).fill(LONG);
		await expect.poll(async () => (await box(field(page))).height).toBeGreaterThan(60 * 20);
		expect(await hidden(page)).toBeLessThanOrEqual(0);
		for (const key of ['Control+Home', 'Control+End']) {
			await field(page).press(key);
			await expect(page.getByTestId('sort-it-out')).toBeInViewport({ ratio: 1 });
		}
	});

	test('Focus lies over the sheet, and Back or a file dialog put away leaves the sheet open', async ({
		page
	}) => {
		await field(page).fill('Across the garden');
		const putAway = () =>
			form(page)
				.locator('input[type="file"]')
				.first()
				.evaluate((el) => el.dispatchEvent(new Event('cancel', { bubbles: true })));
		await putAway();
		await enter(page).click();
		await expect(full(page)).toBeVisible();
		await putAway();
		await field(page).pressSequentially('!');
		await expect(full(page)).toBeVisible();
		// What the system's Back asks of a modal dialog.
		await full(page).evaluate((el) => el instanceof HTMLDialogElement && el.requestClose());
		await expect(full(page)).toHaveCount(0);
		await expect(sheet(page)).toBeVisible();
		await expect(field(page)).toHaveValue('Across the garden!');
	});

	test('the Tab key never leads under the bar or the row on top, either way', async ({ page }) => {
		await page.setViewportSize({ width: 400, height: 600 });
		await enter(page).click();
		await field(page).fill('Sandra wünscht sich ein Klavier. Erinnern: Notenbuch schicken.');
		await page.getByTestId('sort-it-out').click();
		await expect(proposals(page)).toBeInViewport();
		const back = full(page).getByRole('button', { name: 'Text', exact: true });
		// The top row of the sheet, its text cut to one line.
		const row = back.locator('..');
		const inside = () => proposals(page).evaluate((el) => el.contains(document.activeElement));
		await back.focus();
		for (const key of ['Tab', 'Shift+Tab']) {
			await page.keyboard.press(key);
			await expect.poll(inside).toBe(true);
			let stops = 0;
			for (; await inside(); stops++) {
				const focused = await box(page.locator(':focus'));
				expect(focused.y, `${key} ${stops}`).toBeGreaterThanOrEqual((await box(row)).bottom);
				expect(focused.bottom, `${key} ${stops}`).toBeLessThanOrEqual((await box(bar(page))).y);
				await page.keyboard.press(key);
			}
			expect(stops).toBeGreaterThanOrEqual(3);
		}
	});

	test('the line being written stays below the row on top', async ({ page }) => {
		await field(page).fill(`${LONG}\nSandra wünscht sich ein Klavier.`);
		await page.getByTestId('sort-it-out').click();
		await sheet(page).getByRole('button', { name: 'Text', exact: true }).click();
		await field(page).press('Control+End');
		await field(page).press('Control+Home');
		await field(page).press('ArrowRight');
		const row = sheet(page).getByRole('button', { name: 'Suggestions (1)' }).locator('..');
		// The cursor is in the first line, so the field's top edge is the line's.
		await expect
			.poll(async () => (await box(field(page))).y - (await box(row)).bottom)
			.toBeGreaterThanOrEqual(0);
	});

	test('the suggestions take the text’s place in Focus, with the way back', async ({ page }) => {
		await enter(page).click();
		await field(page).fill('Sandra wünscht sich ein Klavier. Erinnern: Notenbuch schicken.');
		await page.getByTestId('sort-it-out').click();
		await expect(proposals(page)).toBeInViewport();
		await expect(full(page)).toBeVisible();
		await expect(field(page)).toBeHidden();
		await full(page).getByRole('button', { name: 'Text', exact: true }).click();
		await expect(field(page)).toBeVisible();
		await leave(page).click();
		await expect(full(page)).toHaveCount(0);
		await sheet(page).getByRole('button', { name: 'Suggestions (2)' }).click();
		await expect(proposals(page)).toBeVisible();
	});
});

const LOOKS = [
	{ width: 400, height: 860, touch: true },
	{ width: 744, height: 1133, touch: true },
	{ width: 1280, height: 800, touch: false }
] as const;

for (const { width, height, touch } of LOOKS) {
	test.describe(`Focus at ${width} px`, () => {
		test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

		const openHome = async (page: Page) => {
			await page.goto('/?compose');
			await appReady(page);
			await expect(field(page)).toBeVisible();
		};

		test('Leave and the primary on top, the column, the bar at the foot', async ({ page }) => {
			await openHome(page);
			await enter(page).click();
			expect(await box(full(page))).toMatchObject({ x: 0, y: 0, width, height });
			expect((await box(field(page))).width).toBe(Math.min(576, width - 32));
			expect(
				await field(page).evaluate((el) => {
					const { fontSize, lineHeight, outlineStyle } = getComputedStyle(el);
					return [parseFloat(fontSize), parseFloat(lineHeight), outlineStyle];
				})
			).toEqual([19, 30.4, 'none']);
			for (const written of ['', LONG]) {
				await field(page).fill(written);
				await expect
					.poll(async () => Math.abs((await box(bar(page))).bottom - height))
					.toBeLessThanOrEqual(1);
				expect((await box(top(page))).y).toBe(0);
				for (const button of [leave(page), page.getByTestId('sort-it-out')])
					await expect(button).toBeInViewport({ ratio: 1 });
				expect(await primaries(page)).toEqual(['Continue']);
			}
		});

		test('no label of the assistant moves a button', async ({ page }) => {
			await openHome(page);
			await enter(page).click();
			const places = async () => [
				await box(leave(page)),
				await box(form(page).getByRole('button', { name: 'Mention a person' })),
				await box(form(page).getByRole('button', { name: /^Day:/ })),
				(await box(form(page).getByRole('switch', { name: 'Share with household' }))).x,
				(await box(bar(page))).y,
				(await box(top(page).locator('.btn').last())).right
			];
			const empty = await places();
			await field(page).fill('Sandra wünscht sich ein Klavier.');
			await expect(top(page).getByTestId('sort-it-out')).toBeEnabled();
			expect(await places()).toEqual(empty);
			await page.getByTestId('sort-it-out').click();
			await expect(top(page).getByTestId('composer-save')).toHaveText(/^\s*Save 2 items/);
			expect(await places()).toEqual(empty);
		});

		test('no label moves a button', async ({ page }) => {
			await addPerson(page, `Quill${runLetters()}`, `Focus${runLetters()}`);
			await page
				.getByTestId('identity-actions')
				.getByRole('link', { name: 'Write a moment' })
				.click();
			await expect(storyField(page)).toBeFocused();
			await field(page).fill('Across the garden');
			await enter(page).click();
			const places = async () => [
				await box(leave(page)),
				await box(save(page)),
				await box(field(page)),
				await box(form(page).getByRole('button', { name: 'Mention a person' })),
				await box(form(page).getByRole('button', { name: /^Day:/ }))
			];
			const before = await places();
			await form(page)
				.getByRole('switch', { name: 'Share with household' })
				.uncheck({ force: true });
			expect(await places()).toEqual(before);

			let letGo = () => {};
			const held = new Promise<void>((resolve) => (letGo = resolve));
			await page.route('**/api/commands', async (route) => {
				await held;
				await route.continue();
			});
			await save(page).click();
			await expect(form(page).getByRole('button', { name: 'Saving…' })).toBeDisabled();
			expect(await places()).toEqual(before);
			letGo();
			await expect(field(page)).toHaveCount(0);
		});
	});
}

const HEAD_LOOKS = [
	{ width: 412, height: 915, touch: true },
	{ width: 744, height: 1133, touch: true },
	{ width: 820, height: 1180, touch: true },
	{ width: 1440, height: 900, touch: false }
] as const;

for (const { width, height, touch } of HEAD_LOOKS) {
	test.describe(`the composer's top row at ${width} px`, () => {
		test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

		const people = (page: Page) => form(page).locator('[data-anchor]');
		const addSomeone = (page: Page) =>
			form(page).getByRole('button', { name: 'Add someone this moment is about' });
		const middle = (of: { y: number; height: number }) => of.y + of.height / 2;
		const icon = (page: Page) => enter(page).locator('svg');
		const putAway = async (page: Page) => {
			await page.getByTestId('quick-forms').getByText('Or use a form:').click();
			await expect(people(page)).toHaveCount(0);
		};

		test.beforeEach(async ({ page }) => {
			await page.goto('/?compose');
			await appReady(page);
			await expect(field(page)).toBeVisible();
			await putAway(page);
		});

		test('nothing moves as the cursor comes and goes', async ({ page }) => {
			const places = async () => ({
				form: await box(form(page)),
				focus: await box(enter(page)),
				field: await box(field(page)),
				bar: await box(bar(page))
			});
			const before = await places();
			await field(page).click();
			await expect(people(page)).toContainText('nobody yet');
			expect(await places()).toEqual(before);
			await putAway(page);
			expect(await places()).toEqual(before);
		});

		test('Focus stands on the line of people and ends where the field ends', async ({ page }) => {
			await field(page).click();
			const focus = await box(enter(page));
			const add = await box(addSomeone(page));
			const text = await box(field(page));
			const drawn = await box(icon(page));
			expect(Math.abs(middle(focus) - middle(add))).toBeLessThanOrEqual(1);
			expect(add.right).toBeLessThanOrEqual(focus.x);
			expect(focus.bottom).toBeLessThanOrEqual(text.y);
			expect([drawn.width, drawn.height]).toEqual([16, 16]);
			expect(Math.abs(drawn.right - text.right)).toBeLessThanOrEqual(1);
		});

		test('Focus is its icon alone, named as before', async ({ page }) => {
			await expect(icon(page)).toBeVisible();
			await expect(enter(page)).toHaveText('');
			await expect(enter(page)).toHaveAccessibleName('Focus');
			await expect(enter(page)).toHaveAttribute('title', 'Focus (⌘/Ctrl + Shift + Enter)');
		});

		if (touch)
			test('a finger hits Focus anywhere in 44 px around its icon', async ({ page }) => {
				await field(page).click();
				const missed = await enter(page).evaluate((el) => {
					const svg = el.querySelector('svg');
					if (!svg) throw new Error('no icon');
					const { x, y, width, height } = svg.getBoundingClientRect();
					const reach = 21.5;
					return [
						[0, -reach],
						[reach, 0],
						[0, reach],
						[-reach, 0]
					].filter(([right = 0, down = 0]) => {
						const hit = document.elementFromPoint(x + width / 2 + right, y + height / 2 + down);
						return !hit || !el.contains(hit);
					});
				});
				expect(missed).toEqual([]);
			});

		test('the card alone shows that the cursor is in the text', async ({ page }) => {
			await field(page).click();
			await expect(field(page)).toHaveCSS('outline-style', 'none');
			const ring = await form(page).evaluate((el) => {
				const probe = document.createElement('i');
				probe.style.color = 'var(--focus-ring)';
				el.append(probe);
				const colour = getComputedStyle(probe).color;
				probe.remove();
				return colour;
			});
			await expect
				.poll(() => form(page).evaluate((el) => getComputedStyle(el).boxShadow))
				.toContain(`${ring} 0px 0px 0px 2px`);
		});

		test('with another control focused the card keeps its quiet ring', async ({ page }) => {
			await form(page).getByRole('button', { name: 'Add photos' }).focus();
			const quiet = await form(page).evaluate((el) => {
				const probe = document.createElement('i');
				probe.style.color = 'color-mix(in oklab, var(--primary) 40%, transparent)';
				el.append(probe);
				const colour = getComputedStyle(probe).color;
				probe.remove();
				return colour;
			});
			await expect
				.poll(() => form(page).evaluate((el) => getComputedStyle(el).boxShadow))
				.toContain(`${quiet} 0px 0px 0px 2px`);
		});

		test('only the cursor in the text gives it a frame where the system draws its own colours', async ({
			page
		}) => {
			await page.emulateMedia({ forcedColors: 'active' });
			const framedOnlyWithCursor = async () => {
				await field(page).click();
				await expect(field(page)).toHaveCSS('outline-style', 'solid');
				await expect(field(page)).toHaveCSS('outline-width', '2px');
				const photos = form(page).getByRole('button', { name: 'Add photos' });
				await photos.focus();
				await expect(photos).toBeFocused();
				await expect(field(page)).toHaveCSS('outline-style', 'none');
			};
			await framedOnlyWithCursor();
			await enter(page).click();
			await expect(full(page)).toBeVisible();
			await framedOnlyWithCursor();
		});

		test('in the page the search takes the whole width under the line and Focus', async ({
			page
		}) => {
			await field(page).click();
			await addSomeone(page).click();
			const search = form(page).getByRole('combobox', { name: 'Find a person…' });
			await expect(search).toBeFocused();
			const around = await box(search.locator('xpath=../..'));
			const card = await box(form(page));
			expect([around.x - card.x, card.right - around.right]).toEqual([12, 12]);
			expect(around.y - (await box(people(page))).bottom).toBe(8);
			expect(around.y).toBeGreaterThanOrEqual((await box(enter(page))).bottom);
		});

		test('in Focus the line of people and the search keep the text’s edges', async ({ page }) => {
			await enter(page).click();
			await expect(full(page)).toBeVisible();
			await addSomeone(page).click();
			const search = form(page).getByRole('combobox', { name: 'Find a person…' });
			await expect(search).toBeFocused();
			const text = await box(field(page));
			const line = await box(people(page));
			const add = await box(addSomeone(page));
			const around = await box(search.locator('xpath=../..'));
			expect([line.x, line.right]).toEqual([text.x, text.right]);
			expect([around.x, around.right]).toEqual([text.x, text.right]);
			expect(add.y - (await box(top(page))).bottom).toBe(12);
			expect(around.y - line.bottom).toBe(8);
		});
	});
}

test.describe('the line of people on two lines', () => {
	test.use({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });

	test('Focus stays on the first one', async ({ page }) => {
		await page.goto('/?compose');
		await appReady(page);
		await field(page).click();
		const line = form(page).locator('[data-anchor]');
		await expect(line).toContainText('nobody yet');
		// Down from the card's top edge: the phone's sheet stands on its foot and grows upwards.
		const place = async () => (await box(enter(page))).y - (await box(form(page))).y;
		const alone = await box(line);
		const before = await place();
		await field(page).fill('Corinne, Rosa and Nadia went swimming');
		await expect(line.locator('[data-suggestion]')).toHaveCount(3);
		for (const left of [2, 1, 0]) {
			await line.locator('[data-suggestion]').first().click();
			await expect(line.locator('[data-suggestion]')).toHaveCount(left);
		}
		expect((await box(line)).height).toBeGreaterThan(alone.height + 20);
		expect(await place()).toBe(before);
	});
});

test.describe('every size in both schemes', () => {
	const choose = async (page: Page, language: string, settled: RegExp) => {
		await page.goto('/settings');
		await page.getByRole('button', { name: language }).click();
		await expect(page.getByRole('heading', { name: settled })).toBeVisible();
	};
	// The choice is stored in the profile, so it would reach every spec that runs after this one.
	test.afterEach(({ page }) => choose(page, 'English', /^Settings$/));

	for (const { language, settled, out } of [
		{ language: 'English', settled: /^Settings$/, out: 'Leave Focus' },
		{ language: 'Deutsch', settled: /^Einstellungen$/, out: 'Fokus verlassen' }
	]) {
		for (const { width, height } of LOOKS) {
			test(`fits at ${width} px with suggestions, in the page and in Focus, in ${language}`, async ({
				page
			}, testInfo) => {
				await choose(page, language, settled);
				await page.setViewportSize({ width, height });
				await page.goto('/?compose');
				// Drawn once the page runs its script, in either language.
				await expect(page.getByTestId('quick-forms')).toBeVisible();
				await field(page).fill('Sandra wünscht sich ein Klavier. Erinnern: Notenbuch schicken.');
				const looks = async (step: string) => {
					for (const scheme of SCHEMES) {
						await page.emulateMedia({ colorScheme: scheme });
						await expectFitsWidth(page);
						await page.screenshot({
							path: testInfo.outputPath(`${step}-${scheme}.png`),
							animations: 'disabled'
						});
					}
				};
				const inFocus = async (step: string) => {
					await field(page).evaluate((el) =>
						el.dispatchEvent(
							new KeyboardEvent('keydown', {
								key: 'Enter',
								ctrlKey: true,
								shiftKey: true,
								bubbles: true
							})
						)
					);
					await expect(full(page)).toBeVisible();
					await looks(step);
					const inside = await full(page).evaluate((el) => {
						const boxes = [el, ...el.querySelectorAll('[class*="overflow-y-auto"]')];
						return Math.max(...boxes.map((part) => part.scrollWidth - part.clientWidth));
					});
					expect(inside, 'sideways in Focus').toBeLessThanOrEqual(0);
					const [first, last] = [
						await box(page.getByRole('button', { name: out })),
						await box(top(page).locator('.btn').last())
					];
					expect(first.right).toBeLessThanOrEqual(last.x);
					await page.getByRole('button', { name: out }).click();
					await expect(full(page)).toHaveCount(0);
				};
				await looks('page-text');
				await inFocus('focus-text');
				await page.getByTestId('sort-it-out').click();
				await expect(proposals(page)).toBeVisible();
				await looks('page-suggestions');
				await inFocus('focus-suggestions');
			});
		}
	}
});
