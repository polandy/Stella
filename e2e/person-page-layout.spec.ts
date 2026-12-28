import { expect, test, type Locator, type Page } from './test';
import { addPerson, fillDate, openPerson, signIn } from './app';
import { atPhoneLooks } from './width';

// The person page's landing view: one column of cards in a fixed order, no tabs (docs/dev/05 §5.5).

/** The cards below the identity card, in the order the page stacks them. */
const CARDS = ['relationships', 'photos', 'story', 'notes', 'gifts', 'mentions'] as const;

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('lands with every card on the page, relationships first and the map above its list', async ({
	page
}) => {
	// Others' stories name Noah, so *Mentioned in* shows; at zero it would not (docs/dev/05 §5.5).
	await openPerson(page, /Noah Brunner/);

	// Nothing waits behind a click any more, so there is no tablist left to click.
	await expect(page.getByRole('tab')).toHaveCount(0);
	for (const card of CARDS) {
		await expect(page.locator(`#section-${card}`)).toBeVisible();
	}

	// Story and notes may stand side by side, so order is read off their tops.
	const identity = (await page.getByTestId('identity-card').boundingBox())!.y;
	const tops = await Promise.all(
		CARDS.map(async (card) => (await page.locator(`#section-${card}`).boundingBox())!.y)
	);
	expect(identity).toBeLessThan(tops[0]);
	expect(tops).toEqual([...tops].sort((a, b) => a - b));

	// The map is a strip across the top and the list takes the full width beneath (docs/dev/05 §5.5).
	const map = page.getByTestId('person-map-preview');
	await expect(map).toBeVisible();
	const mapBox = (await map.boundingBox())!;
	const listBox = (await page.getByTestId('relationship-list').boundingBox())!;
	expect(mapBox.y + mapBox.height).toBeLessThanOrEqual(listBox.y);
	expect(listBox.width).toBeGreaterThanOrEqual(mapBox.width - 1);

	// The story card carries its own name rather than borrowing a tab's.
	await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible();
});

test('the identity card shows the rows it holds and folds the empty ones behind one button', async ({
	page
}) => {
	await openPerson(page, /Lena Brunner/);

	const card = page.getByTestId('identity-card');
	// She is in circles: they are stated among the facts, and edited there, behind their +.
	await expect(card.getByTestId('identity-facts')).toContainText('Klasse 5b');
	await expect(card.getByRole('button', { name: 'Join a circle' })).toBeVisible();

	// She has no tags, so that row waits behind the quiet button.
	const addMore = card.getByTestId('identity-add-more');
	await expect(addMore).toBeVisible();
	await expect(card.locator('section[data-row="Tags"]')).toHaveCount(0);

	await addMore.click();
	await expect(card.locator('section[data-row="Tags"]')).toBeVisible();
	await expect(addMore).toHaveCount(0);
});

test('logging a touchpoint comes back to the story card it was submitted from', async ({
	page
}) => {
	await openPerson(page, /Lena Brunner/);

	const story = page.locator('#section-story');
	const entries = story.getByTestId('story-timeline').locator('> li');
	const before = await entries.count();

	await story.getByRole('button', { name: 'Log contact' }).click();
	await story.getByLabel('Kind').selectOption('call');
	await fillDate(story, 'Day', '2026-01-05');
	await story.getByRole('button', { name: 'Log interaction' }).click();

	// A native post reloads the page, so the redirect must land back on the card.
	await expect(page).toHaveURL(/#section-story$/);
	await expect(entries).toHaveCount(before + 1);
});

test('a bookmark still holding the old ?tab= is answered with the card it meant', async ({
	page
}) => {
	await openPerson(page, /Lena Brunner/);
	const id = new URL(page.url()).pathname.split('/').pop()!;

	// The tabs are gone, but the links people saved are not (docs/dev/05 §5.5).
	await page.goto(`/contacts/${id}?tab=photos`);

	await expect(page).toHaveURL(`/contacts/${id}#section-photos`);
	await expect(page.locator('#section-photos')).toBeVisible();
});

/** The pencil ends the value's last line rather than standing under it. */
async function expectPencilOnLastLine(fact: Locator): Promise<void> {
	const boxes = await fact.locator('[data-edit]').evaluate((button) => {
		const texts = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
		const lines: DOMRect[] = [];
		for (let node = texts.nextNode(); node; node = texts.nextNode()) {
			if (!node.textContent?.trim() || node.parentElement?.closest('.sr-only')) continue;
			const range = document.createRange();
			range.selectNodeContents(node);
			lines.push(...range.getClientRects());
		}
		const bottom = Math.max(...lines.map((line) => line.bottom));
		const last = lines.filter((line) => bottom - line.bottom < 4);
		const pencil = button.querySelector('.edit-pencil')!.getBoundingClientRect();
		return {
			textBottom: bottom,
			lineStart: Math.min(...last.map((line) => line.left)),
			pencilBottom: pencil.bottom,
			pencilLeft: pencil.left
		};
	});
	expect(Math.abs(boxes.pencilBottom - boxes.textBottom)).toBeLessThanOrEqual(6);
	expect(boxes.pencilLeft).toBeGreaterThan(boxes.lineStart);
}

/** The "·" is drawn by the part behind it, so it must read as quietly as the fact's label. */
async function expectQuietDot(fact: Locator): Promise<void> {
	const label = await fact.locator('dt').evaluate((el) => getComputedStyle(el).color);
	const dot = await fact
		.locator('.dot-line > span > span:nth-child(2)')
		.evaluate((el) => getComputedStyle(el, '::before').color);
	expect(dot).toBe(label);
}

/** The card's dates editor, opened through the birthday slot of a person with no dates yet. */
async function openFirstDate(page: Page, name: string): Promise<Locator> {
	await addPerson(page, 'Pencil', name);
	const card = page.getByTestId('identity-card');
	await card.getByTestId('identity-add-more').click();
	await card.locator('[data-fact="birthday"] button').click();
	return card;
}

async function saveDate(card: Locator): Promise<void> {
	await card.getByTestId('add-date').getByRole('button', { name: 'Add' }).click();
	await expect(card.getByRole('button', { name: /^Remove / })).toBeVisible();
	await card.getByRole('button', { name: 'Done' }).click();
}

test.describe('on a phone', () => {
	test.use({ hasTouch: true });

	test("the pencil of a date fact sits on the date's last line", async ({ page }) => {
		await openPerson(page, /Hans/);
		const facts = page
			.getByTestId('identity-facts')
			.locator('[data-fact="birthday"], [data-fact^="date-"]');
		await expect(facts.first()).toContainText('years');
		await expect(facts).not.toHaveCount(1);

		await atPhoneLooks(page, async () => {
			for (const fact of await facts.all()) {
				await expectPencilOnLastLine(fact);
				await expectQuietDot(fact);
			}
		});
	});

	test('a date without a year keeps the pencil after the date', async ({ page }) => {
		const card = await openFirstDate(page, 'Yearless');
		await card.getByRole('button', { name: 'Add a date' }).click();
		await card.getByLabel('Kind').selectOption({ label: 'Anniversary' });
		const day = card.getByRole('group', { name: 'Day' });
		await day.getByLabel('Month', { exact: true }).selectOption('6');
		await day.getByLabel('Day', { exact: true }).fill('13');
		await saveDate(card);

		const fact = card.locator('[data-fact^="date-"]');
		await expect(fact).toContainText('13 June');
		await expect(fact).not.toContainText('years');
		await atPhoneLooks(page, () => expectPencilOnLastLine(fact));
	});

	test('an estimated age keeps the pencil after its year', async ({ page }) => {
		const card = await openFirstDate(page, 'Estimated');
		await card.getByTestId('profile-birthday').getByRole('button', { name: 'Enter' }).click();
		await card.getByTestId('birthday-form').getByLabel('or age').fill('40');
		await card.getByTestId('birthday-form').getByRole('button', { name: 'Save' }).click();
		await expect(card.getByTestId('birthday-value')).toContainText('around 2010');
		await card.getByRole('button', { name: 'Done' }).click();

		const fact = card.locator('[data-fact="birthday"]');
		await expect(fact).toContainText('around 2010');
		await atPhoneLooks(page, async () => {
			await expectPencilOnLastLine(fact);
			await expectQuietDot(fact);
		});
	});

	test('no control of the People card reaches past the screen', async ({ page }) => {
		await openPerson(page, /Hans/);

		await atPhoneLooks(page, async () => {
			// Every card built on `Section` shares the head; Gifts and To-dos carry the most beside it.
			for (const card of ['relationships', 'gifts', 'todos']) {
				const controls = page.locator(`#section-${card}`).locator('button:visible, a:visible');
				await expect(controls.first()).toBeVisible();
				const past = await controls.evaluateAll((all) =>
					all
						.filter((control) => control.getBoundingClientRect().right > window.innerWidth)
						.map((control) => control.textContent?.trim() || control.getAttribute('aria-label'))
				);
				expect(past, card).toEqual([]);
			}
		});
	});
});
