import { expect, test, type Page, type Route } from '@playwright/test';
import { editPeople, enlargeMap, openPeople, openPerson, pickPerson, signIn } from './app';
import { LINK, seedHousehold } from './seed';
import { stateOf } from './graph-canvas';

// The indicator and the map keeping step during an undo window (docs/dev/05 §5.7, docs/dev/02 §2.23); saves are held open by the test, a seam rather than a sleep.

// A pair per case: the restore is add-only by a name-derived id, so a shared pair would seed nobody the second time.
const ANNA = 'Anna Wildbach';
const BERT = 'Bert Wildbach';
const CARL = 'Carl Wildbach';
const DORA = 'Dora Wildbach';
/** `seed.ts` derives ids from the name, and the canvas addresses its nodes by contact id. */
const DORA_ID = 'e2e-dora-wildbach';

/** A form post, and an addition sent as a command through the outbox (docs/dev/04 §4.11.2). */
async function holdSaves(page: Page): Promise<() => void> {
	let release!: () => void;
	const held = new Promise<void>((resolve) => (release = resolve));
	const hold = async (route: Route) => {
		if (route.request().method() === 'POST') await held;
		await route.continue();
	};
	await page.route('**/contacts/**', hold);
	await page.route('**/api/commands', hold);
	return release;
}

const enteredRow = (page: Page, otherName: string) =>
	page.getByTestId('relationship-list').locator('li').filter({ hasText: otherName });

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('says it is working while a change is in flight, without moving the page', async ({
	page
}) => {
	await seedHousehold(page, [ANNA, BERT]);
	await openPerson(page, new RegExp(ANNA));

	const heading = page.getByRole('heading', { name: ANNA });
	const release = await holdSaves(page);

	await page.getByRole('button', { name: 'Add relationship' }).click();
	const form = page.locator('form[action="?/addRelationship"]');
	await form.locator('select[name=typeChoice]').selectOption({ label: 'Knows' });
	await pickPerson(form.getByLabel('Person'), BERT);
	// Measured after opening scrolls the card into view; from here only the indicator changes, so anything that moves, it moved.
	const before = await heading.boundingBox();
	await form.getByRole('button', { name: 'Add', exact: true }).click();

	const indicator = page.getByTestId('activity-indicator');
	await expect(indicator).toBeVisible();
	await expect(indicator).toContainText('Updating');
	// It floats over the page rather than in it: the heading has not moved a pixel.
	expect(await heading.boundingBox()).toEqual(before);

	release();
	await expect(enteredRow(page, BERT)).toHaveCount(1);
	await expect(indicator).toHaveCount(0);
});

test('takes a removed link out of the map at once, before it is sent', async ({ page }) => {
	await seedHousehold(page, [CARL, DORA], [{ from: CARL, to: DORA, type: LINK.siblingOf }]);
	await openPerson(page, new RegExp(CARL));
	await enlargeMap(page);

	// The map is a canvas; this is the renderer answering, not the model being re-read.
	await expect.poll(() => stateOf(page, DORA_ID)).toBe('drawn');

	const posts: string[] = [];
	page.on('request', (request) => {
		if (request.method() === 'POST') posts.push(request.url());
	});

	await editPeople(page);
	await enteredRow(page, DORA)
		.getByRole('button', { name: `Remove the link to ${DORA}` })
		.click();

	await expect(enteredRow(page, DORA)).toHaveCount(0);
	await expect(page.getByTestId('toast-undo')).toContainText('Relationship removed');
	await expect.poll(() => stateOf(page, DORA_ID)).toBe('absent');
	// The undo window is still open: the household's copy still has the link.
	expect(posts).toEqual([]);

	// Waited for by the event, not the navigation: the post reaches this process after `openPeople` returns, and the recorder registered first.
	const sent = page.waitForRequest((request) => request.method() === 'POST');
	await openPeople(page);
	await sent;
	expect(posts.length).toBeGreaterThan(0);
});

// The workbench is served only by `bun run dev` or with `DEBUG_PAGES` (docs/dev/07); the suite's build has neither.
test('does not serve the workbench from a build that did not ask for it', async ({ page }) => {
	const response = await page.goto('/settings/debug');

	expect(response?.status()).toBe(404);
	await expect(page.getByRole('heading', { name: 'Activity indicator' })).toHaveCount(0);
});
