import { expect, test, type Page } from '@playwright/test';
import { CLAIMS_PER_GROUP } from '../src/lib/suggestions/paging';
import { appReady, fromPeopleMenu, signIn } from './app';
import { LINK, seedHousehold } from './seed';

// Links to the Relationships card land on it (docs/dev/05 §5.5), once a dead `#relationships`; a short window, Markus read-only, the Imboden family its own.

const MARKUS = 'demo-c-markus';
const SURNAME = 'Imboden';
const card = (page: Page) => page.locator('#section-relationships');

test.use({ viewport: { width: 412, height: 480 } });

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

/** On the card: the address names it and the window shows it. */
async function landedOnTheCard(page: Page): Promise<void> {
	await expect(page).toHaveURL(/#section-relationships$/);
	await expect(card(page)).toBeInViewport();
}

test('the card’s Check relationships opens the review on the card', async ({ page }) => {
	await page.goto(`/contacts/${MARKUS}`);
	const name = page.getByRole('heading', { name: 'Markus Brunner', exact: true });
	await expect(name).toBeInViewport();
	await appReady(page);

	await fromPeopleMenu(page, 'Check relationships');

	await expect(page.getByTestId('kin-review')).toBeVisible();
	await landedOnTheCard(page);
	// The page moved: the identity card at its top is scrolled away.
	await expect(name).not.toBeInViewport();
});

test('Settings → Relationships leads to the person’s card, and Open all to their review', async ({
	page
}) => {
	const one = `Ueli ${SURNAME}`;
	const other = `Mia ${SURNAME}`;
	const parents = ['Anton', 'Berta', 'Carl', 'Dora', 'Emil', 'Frieda', 'Gustav'].map(
		(first) => `${first} ${SURNAME}`
	);
	expect(parents.length).toBeGreaterThan(CLAIMS_PER_GROUP);
	await seedHousehold(
		page,
		[one, other, ...parents],
		[
			{ from: one, to: other, type: LINK.siblingOf },
			...parents.map((parent) => ({ from: parent, to: one, type: LINK.parentOf }))
		]
	);

	const review = `/settings/relationships?review&q=${SURNAME}`;
	const group = page.locator('main section').filter({ hasText: `is a parent of ${other}` });

	await page.goto(review);
	// The group's heading link, first in the group; the reasons below name people too.
	await group.getByRole('link', { name: other }).first().click();
	await expect(page.getByRole('heading', { name: other, exact: true })).toBeAttached();
	await landedOnTheCard(page);

	await page.goto(review);
	await group.getByRole('link', { name: `Open all ${parents.length}` }).click();
	await expect(page.getByTestId('kin-review')).toBeVisible();
	await landedOnTheCard(page);
});
