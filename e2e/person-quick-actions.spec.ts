import { expect, test, type Page } from './test';
import { addPerson, appReady, signIn } from './app';
import { atPhoneLooks, expectFitsWidth, PHONE_SIZES } from './width';

// The three actions at the top of a person's page (docs/dev/design/screens/person.md); cases that write add their own person.

const LENA = 'demo-c-lena';
const actions = (page: Page) => page.getByTestId('identity-actions');
const write = (page: Page) => actions(page).getByRole('link', { name: 'Write a moment' });
const gift = (page: Page) => actions(page).getByRole('link', { name: 'Gift idea' });
const todo = (page: Page) => actions(page).getByRole('link', { name: 'To-do' });
const giftTitle = (page: Page) => page.locator('#section-gifts form input[name="title"]');
const todoTitle = (page: Page) => page.locator('#section-todos form input[name="title"]');

async function openLena(page: Page): Promise<void> {
	await page.goto(`/contacts/${LENA}`);
	await expect(page.getByRole('heading', { name: 'Lena Brunner', exact: true })).toBeVisible();
	await appReady(page);
}

async function newPerson(page: Page): Promise<void> {
	const letters = Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
	await addPerson(page, 'Odile', `Quickly${letters}`);
}

test.beforeEach(async ({ page, javaScriptEnabled }) => {
	// `signIn` waits for the hydrated shell; without scripts the stored session is enough.
	if (javaScriptEnabled !== false) await signIn(page);
});

for (const [device, size] of [
	['phone', { width: 412, height: 915 }],
	['desktop', { width: 1280, height: 800 }]
] as const) {
	test.describe(device, () => {
		test.use({ viewport: size });

		test("the top of a person's page offers Write, Gift idea and To-do", async ({ page }) => {
			await openLena(page);

			await expect(write(page)).toHaveText('Write');
			await expect(gift(page)).toHaveText('Gift idea');
			await expect(todo(page)).toHaveText('To-do');
			await expect(gift(page)).toHaveAttribute('href', `/contacts/${LENA}?gift=idea`);
			await expect(todo(page)).toHaveAttribute('href', `/contacts/${LENA}?todo=new`);
		});

		test('Gift idea opens the idea form with focus in its title field', async ({ page }) => {
			await openLena(page);

			await gift(page).click();

			await expect(giftTitle(page)).toBeFocused();
			await expect(giftTitle(page)).toBeInViewport();
		});

		test('To-do opens the to-do form with focus in its title field', async ({ page }) => {
			await openLena(page);

			await todo(page).click();

			await expect(todoTitle(page)).toBeFocused();
			await expect(todoTitle(page)).toBeInViewport();
		});

		test('Write opens the composer for that person', async ({ page }) => {
			await openLena(page);

			await write(page).click();

			await expect(
				page
					.getByTestId('story-composer')
					.getByRole('textbox', { name: 'What happened with Lena?' })
			).toBeFocused();
		});

		test('a form already open is scrolled to and takes the focus again', async ({ page }) => {
			await openLena(page);
			for (const [button, field] of [
				[gift(page), giftTitle(page)],
				[todo(page), todoTitle(page)]
			] as const) {
				await button.click();
				await expect(field).toBeFocused();
				await field.fill('Half typed');
				await button.scrollIntoViewIfNeeded();
				await button.focus();

				await button.click();

				await expect(field).toBeFocused();
				await expect(field).toBeInViewport();
				await expect(field).toHaveValue('Half typed');
			}
		});
	});
}

test('Gift idea turns a form open for a received gift into the idea form', async ({ page }) => {
	await openLena(page);
	const card = page.locator('#section-gifts');
	await card.getByRole('button', { name: 'More for gifts' }).click();
	await page.getByRole('menuitem', { name: 'Received' }).click();
	await expect(card.getByRole('heading', { name: 'Received from Lena Brunner' })).toBeVisible();

	await gift(page).click();

	await expect(card.getByRole('heading', { name: 'Idea for Lena Brunner' })).toBeVisible();
	await expect(giftTitle(page)).toBeFocused();
});

test('the first to-do of a person leaves the form closed once saved from the address', async ({
	page
}) => {
	await newPerson(page);
	await page.goto(`${new URL(page.url()).pathname}?todo=new`);
	await appReady(page);
	await todoTitle(page).fill('Return the book');

	await page.locator('#section-todos form').getByRole('button', { name: /^Save/ }).click();

	await expect(page.getByTestId('todos').getByText('Return the book')).toBeVisible();
	await expect(todoTitle(page)).toHaveCount(0);
});

test.describe('without JavaScript', () => {
	test.use({ javaScriptEnabled: false });

	test('both links open the page with their form', async ({ page }) => {
		await page.goto(`/contacts/${LENA}`);

		await gift(page).click();
		await expect(giftTitle(page)).toBeVisible();

		await todo(page).click();
		await expect(todoTitle(page)).toBeVisible();
	});
});

/** The words of the name that are wrapped across two lines. */
function brokenWords(page: Page): Promise<string[]> {
	return page
		.getByTestId('identity-card')
		.getByRole('heading')
		.evaluate((heading) => {
			const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
			const broken: string[] = [];
			for (let node = walker.nextNode(); node; node = walker.nextNode()) {
				for (const match of node.textContent!.matchAll(/\S+/g)) {
					const range = document.createRange();
					range.setStart(node, match.index);
					range.setEnd(node, match.index + match[0].length);
					if (range.getClientRects().length > 1) broken.push(match[0]);
				}
			}
			return broken;
		});
}

/** Each button's box; one row, 44 px high, inside the card and no label cut off. */
async function expectOneRow(page: Page): Promise<void> {
	const card = await page.getByTestId('identity-card').boundingBox();
	const buttons = actions(page).locator('a');
	await expect(buttons).toHaveCount(3);
	const inset = await page.getByTestId('identity-card').evaluate((node) => {
		const style = getComputedStyle(node);
		return { left: parseFloat(style.paddingLeft), right: parseFloat(style.paddingRight) };
	});
	const boxes = await buttons.evaluateAll((nodes) =>
		nodes.map((node) => {
			const { top, height, left, right } = node.getBoundingClientRect();
			return { top, height, left, right, cut: node.scrollWidth > node.clientWidth };
		})
	);
	for (const box of boxes) {
		expect(box.height).toBeGreaterThanOrEqual(44);
		expect(box.top).toBe(boxes[0]!.top);
		expect(box.left).toBeGreaterThanOrEqual(card!.x + inset.left);
		expect(box.right).toBeLessThanOrEqual(card!.x + card!.width - inset.right);
		expect(box.cut).toBe(false);
	}
	const menu = (await actions(page).locator('button').first().boundingBox())!;
	const name = (await page.getByTestId('identity-card').getByRole('heading').boundingBox())!;
	expect(menu.x + menu.width).toBeLessThanOrEqual(card!.x + card!.width);
	// In the corner above the three, beside the name or over it.
	expect(menu.y + menu.height).toBeLessThanOrEqual(boxes[0]!.top);
	expect(name.x + name.width <= menu.x || menu.y + menu.height <= name.y).toBe(true);
	expect(await brokenWords(page)).toEqual([]);
}

test('the three buttons are at least 44 px high and share one row at 320 and 412 px', async ({
	page
}) => {
	await openLena(page);

	await atPhoneLooks(page, () => expectOneRow(page));
});

test('the ⋯ gets a strip of its own only below 360 px', async ({ page }) => {
	await openLena(page);
	const card = page.getByTestId('identity-card');

	await page.setViewportSize({ width: 359, height: 800 });
	await expect(card).toHaveCSS('padding-top', '64px');

	await page.setViewportSize({ width: 360, height: 800 });
	await expect(card).toHaveCSS('padding-top', '16px');
});

test('the row fits on a phone and a tablet', async ({ page }) => {
	await openLena(page);

	for (const size of [...PHONE_SIZES, { width: 390, height: 844 }, { width: 1194, height: 834 }]) {
		await page.setViewportSize(size);
		await expectFitsWidth(page);
	}
});

test.describe('in German', () => {
	test.afterEach(async ({ page }) => {
		await page.goto('/settings');
		await page.getByRole('button', { name: 'English' }).click();
		await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
	});

	test('the German words stay whole at 320 and 412 px', async ({ page }) => {
		await page.goto('/settings');
		await page.getByRole('button', { name: 'Deutsch' }).click();
		await expect(page.getByRole('heading', { name: 'Einstellungen', exact: true })).toBeVisible();
		await page.goto(`/contacts/${LENA}`);
		const festhalten = actions(page).getByRole('link', { name: 'Moment festhalten' });
		await expect(festhalten).toHaveText('Festhalten');
		await expect(actions(page).getByText('Geschenkidee', { exact: true })).toBeVisible();
		await expect(actions(page).getByText('Todo', { exact: true })).toBeVisible();

		await atPhoneLooks(page, () => expectOneRow(page));
	});
});
