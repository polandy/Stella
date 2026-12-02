import { expect, test, type Page } from '@playwright/test';
import { signIn } from './app';

// From a circle's page into the graph and back (docs/dev/02 §2.7, docs/dev/05 §5.5, §5.8); read-only.

/** A seeded circle with several members, so the map around it is worth drawing. */
const CIRCLE = 'Turnverein Länggasse';

/** Opens the circle's page through the app's own links, and answers with its id. */
async function openCircle(page: Page): Promise<string> {
	await page.goto('/circles');
	await page.getByTestId('circle-cards').getByRole('link', { name: CIRCLE }).click();
	await expect(page.getByRole('heading', { level: 1, name: CIRCLE })).toBeVisible();
	return new URL(page.url()).pathname.split('/').pop()!;
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('carries a circle into the graph and offers the way back to its page', async ({ page }) => {
	const id = await openCircle(page);

	await page.getByRole('link', { name: 'Open in the graph' }).click();

	// The route opens with its centre selected, so the panel says which node it was handed.
	await expect(page).toHaveURL(`/graph?center=${id}`);
	await expect(page.locator('canvas').first()).toBeVisible();
	const peek = page.getByRole('complementary');
	await expect(peek.getByText(CIRCLE)).toBeVisible();
	await expect(peek.getByText('Shared context')).toBeVisible();

	// And the graph knows it came from a circle: back to /circles, not to a person's profile.
	await page.getByRole('link', { name: `Back to the ${CIRCLE} circle` }).click();
	await expect(page).toHaveURL(`/circles/${id}`);
	await expect(page.getByRole('heading', { level: 1, name: CIRCLE })).toBeVisible();
});

test('a circle node’s panel leads to the circle’s own page', async ({ page }) => {
	const id = await openCircle(page);
	await page.getByRole('link', { name: 'Open in the graph' }).click();
	await expect(page.locator('canvas').first()).toBeVisible();

	// The counterpart of "Open profile" on a person node — the exit a circle node owns.
	await page.getByRole('complementary').getByRole('link', { name: 'Open the circle' }).click();
	await expect(page).toHaveURL(`/circles/${id}`);
	await expect(page.getByRole('heading', { level: 1, name: CIRCLE })).toBeVisible();
});
