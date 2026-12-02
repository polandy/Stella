import { expect, test, type Locator, type Page } from '@playwright/test';
import { signIn } from './app';
import { LINK, seedHousehold } from './seed';

// A keyboard answer keeps its place (docs/dev/05 §5.5); each case asserts which control has focus, never merely "not body", on its own seeded family.

const REVIEW = '/settings/relationships';

const reviewFor = (surname: string) => `${REVIEW}?review&q=${surname}`;

const rows = (page: Page) => page.locator('main [data-kin-row]');

const rowByKey = (page: Page, key: string) => page.locator(`main [data-kin-row="${key}"]`);

const answerIn = (row: Locator, control: 'Accept' | 'Decline') =>
	row.getByRole('button', { name: control });

/** From the neighbour with Tab, so `:focus-visible` holds; without it this would test the pointer path. */
async function tabTo(page: Page, row: Locator, control: 'Accept' | 'Decline'): Promise<Locator> {
	const accept = answerIn(row, 'Accept');
	const decline = answerIn(row, 'Decline');
	if (control === 'Decline') {
		await accept.focus();
		await page.keyboard.press('Tab');
	} else {
		await decline.focus();
		await page.keyboard.press('Shift+Tab');
	}
	const target = control === 'Accept' ? accept : decline;
	await expect(target).toBeFocused();
	expect(await target.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
	return target;
}

async function twoRowsOfOneCard(page: Page, surname: string): Promise<string[]> {
	const [one, other, mother, father] = ['Linus', 'Frida', 'Agnes', 'Konrad'].map(
		(first) => `${first} ${surname}`
	);
	await seedHousehold(
		page,
		[one, other, mother, father],
		[
			{ from: one, to: other, type: LINK.siblingOf },
			{ from: mother, to: one, type: LINK.parentOf },
			{ from: father, to: one, type: LINK.parentOf }
		]
	);
	await page.goto(reviewFor(surname));
	const card = page
		.locator('main section')
		.filter({ hasText: `${mother} is a parent of ${other}` });
	const cardRows = card.locator('[data-kin-row]');
	await expect(cardRows).toHaveCount(2);
	return cardRows.evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.kinRow ?? ''));
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

for (const control of ['Decline', 'Accept'] as const) {
	test(`a keyboard ${control} hands focus to the ${control} of the row that took its place`, async ({
		page
	}) => {
		const [answered, next] = await twoRowsOfOneCard(page, `Fokus${control}`);

		await (await tabTo(page, rowByKey(page, answered), control)).press('Enter');

		// The reader is on the same answer one row down, so a run of Enter goes on down the list.
		await expect(rowByKey(page, answered)).toHaveCount(0);
		await expect(answerIn(rowByKey(page, next), control)).toBeFocused();
	});
}

test('a keyboard answer carries on under reduced motion, where the row goes at once', async ({
	page
}) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	const [answered, next] = await twoRowsOfOneCard(page, 'Fokusruhig');

	await (await tabTo(page, rowByKey(page, answered), 'Decline')).press('Enter');

	await expect(rowByKey(page, answered)).toHaveCount(0);
	await expect(answerIn(rowByKey(page, next), 'Decline')).toBeFocused();
});

test("a person's last answer carries focus on into the next person's first row", async ({
	page
}) => {
	// Two cards; their order is the page's, so it is read rather than assumed.
	const surname = 'Fokuskarte';
	const [one, second, third, parent] = ['Levin', 'Maren', 'Ruben', 'Hedwig'].map(
		(first) => `${first} ${surname}`
	);
	await seedHousehold(
		page,
		[one, second, third, parent],
		[
			{ from: one, to: second, type: LINK.siblingOf },
			{ from: one, to: third, type: LINK.siblingOf },
			{ from: parent, to: one, type: LINK.parentOf }
		]
	);
	await page.goto(reviewFor(surname));

	const cards = page.locator('main section').filter({ has: page.locator('[data-kin-row]') });
	// However many claims the rules raise here, there are at least the two people's cards.
	await expect(cards.nth(1)).toBeVisible();
	const firstCardKeys = await cards
		.nth(0)
		.locator('[data-kin-row]')
		.evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.kinRow ?? ''));
	const secondCardFirst = await cards
		.nth(1)
		.locator('[data-kin-row]')
		.first()
		.getAttribute('data-kin-row');
	// Answer the first card down to its last row, so this answer is that person's last one.
	const last = firstCardKeys.at(-1)!;
	for (const key of firstCardKeys.slice(0, -1)) {
		await answerIn(rowByKey(page, key), 'Decline').click();
		await expect(rowByKey(page, key)).toHaveCount(0);
	}

	await (await tabTo(page, rowByKey(page, last), 'Decline')).press('Enter');

	await expect(rowByKey(page, last)).toHaveCount(0);
	await expect(answerIn(rowByKey(page, secondCardFirst!), 'Decline')).toBeFocused();
});

test('the last answer on the screen hands focus to its heading', async ({ page }) => {
	const surname = 'Fokusende';
	const [one, other, parent] = ['Ilvy', 'Jannis', 'Rosmarie'].map((first) => `${first} ${surname}`);
	await seedHousehold(
		page,
		[one, other, parent],
		[
			{ from: one, to: other, type: LINK.siblingOf },
			{ from: parent, to: one, type: LINK.parentOf }
		]
	);
	await page.goto(reviewFor(surname));
	await expect(rows(page)).toHaveCount(1);

	await (await tabTo(page, rows(page).first(), 'Accept')).press('Enter');

	// Nothing is left, so focus lands on the screen's heading rather than on the page.
	await expect(rows(page)).toHaveCount(0);
	await expect(page.getByRole('heading', { level: 1, name: 'Check relationships' })).toBeFocused();
});

test('a click answers without moving focus', async ({ page }) => {
	// The pointer path must not move focus, which could scroll and undo the hold; the row having left is the positive signal.
	const [answered, next] = await twoRowsOfOneCard(page, 'Fokusmaus');

	await answerIn(rowByKey(page, answered), 'Accept').click();

	await expect(rowByKey(page, answered)).toHaveCount(0);
	await expect(page.getByTestId('toast-undo')).toBeVisible();
	await expect(answerIn(rowByKey(page, next), 'Accept')).not.toBeFocused();
	await expect(
		page.getByRole('heading', { level: 1, name: 'Check relationships' })
	).not.toBeFocused();
});
