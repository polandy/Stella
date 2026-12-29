import { expect, test, type Page } from './test';
import {
	addPerson,
	appReady,
	factEditor,
	nextTurnedAway,
	onlineWhileShut,
	openPerson,
	pickPerson,
	profileRow,
	shutStella,
	signIn
} from './app';

// What a person's page and *Add person* keep offline (docs/dev/02 §2.18); tag and circle go to Chipo, as `person-page-layout.spec.ts` needs Lena tagless.

/** Stella's answer to the next sending of the outbox (see `offline-capture.spec.ts`). */
const nextSending = (page: Page) =>
	page.waitForResponse(
		(response) => response.url().endsWith('/api/commands') && response.request().method() === 'POST'
	);

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('keeps a note offline at the top of the notes, edits it, and sends it when the app opens', async ({
	page,
	context
}, testInfo) => {
	// One note per repeat, so `--repeat-each` finds only its own.
	const garden = `a kept note about the garden, run ${testInfo.repeatEachIndex}`;
	const orchard = `a kept note about the orchard, run ${testInfo.repeatEachIndex}`;
	await openPerson(page, /Lena Brunner/);
	await shutStella(page);
	await context.setOffline(true);

	await page.getByRole('button', { name: 'Add note' }).click();
	await page.getByRole('textbox', { name: 'Note' }).fill(garden);
	await page.getByRole('button', { name: 'Add note' }).click();
	const keptNote = page.getByTestId('kept-notes').locator('li');
	await expect(keptNote).toContainText(garden);
	await expect(keptNote).toContainText('Not sent yet');

	await keptNote.getByRole('button', { name: 'Edit' }).click();
	const field = page.getByRole('textbox', { name: 'Note' });
	await expect(field).toHaveValue(garden);
	await field.fill(orchard);
	const editTurnedAway = nextTurnedAway(page);
	await page.getByRole('button', { name: 'Save' }).last().click();
	await expect(keptNote).toContainText(orchard);
	await editTurnedAway;

	// Also on Home, saying whom it is about — seen there while the way to Stella is held shut.
	await onlineWhileShut(page);
	await page.goto('/');
	// Hydration first, so the two do not share one expect's patience.
	await appReady(page);
	await expect(page.getByTestId('outbox')).toContainText('note on Lena Brunner');
	await expect(page.getByTestId('outbox')).toContainText(orchard);
	// Left before it is closed: closing drops the route and lets a still-held sending through to Stella; leaving cancels it.
	await page.goto('about:blank');
	await page.close();

	const opened = await context.newPage();
	const sent = nextSending(opened);
	await opened.goto('/');
	await sent;
	await expect(opened.getByTestId('outbox')).toHaveCount(0);
	await openPerson(opened, /Lena Brunner/);
	await expect(opened.getByText(orchard, { exact: true })).toBeVisible();
	await expect(opened.getByText(garden, { exact: true })).toHaveCount(0);
	await expect(opened.getByTestId('kept-notes')).toHaveCount(0);
});

test('keeps a call offline in the story, edits its kind and title, and sends it when back online', async ({
	page,
	context
}) => {
	await openPerson(page, /Lena Brunner/);
	const story = page.locator('#section-story');
	await context.setOffline(true);

	await story.getByRole('button', { name: 'Log contact' }).click();
	await page.locator('select[name=kind]').selectOption('video');
	await page.locator('input[name=title]').fill('a kept video call');
	await page.getByRole('button', { name: 'Log interaction' }).click();
	const keptLog = page.getByTestId('kept-logs').locator('li');
	await expect(keptLog).toContainText('a kept video call');
	await expect(keptLog).toContainText('Video');

	await keptLog.getByRole('button', { name: 'Edit' }).click();
	await expect(page.locator('input[name=title]')).toHaveValue('a kept video call');
	await expect(page.locator('select[name=kind]')).toHaveValue('video');
	await page.locator('input[name=title]').fill('a kept video call, edited');
	await page.getByRole('button', { name: 'Save' }).last().click();
	await expect(keptLog).toContainText('a kept video call, edited');

	await context.setOffline(false);
	await expect(
		page.locator('[data-story-item]', { hasText: 'a kept video call, edited' })
	).toBeVisible();
	await expect(page.getByTestId('kept-logs')).toHaveCount(0);
});

test('keeps a tag and a circle offline as dashed chips and sends them when back online', async ({
	page,
	context
}) => {
	await addPerson(page, 'Chipo', 'Vogelsang');
	await context.setOffline(true);

	const tags = await profileRow(page, 'Tags');
	await tags.getByRole('button', { name: 'Add' }).click();
	await tags.getByPlaceholder('Tag name').fill('offline-choir');
	await tags.getByRole('button', { name: 'Add', exact: true }).last().click();
	await expect(tags.locator('li[data-outbox-state]')).toContainText('offline-choir');

	const circles = await factEditor(page, 'circles');
	await circles.getByPlaceholder('Join or create a circle…').fill('Offline Walkers');
	await circles.getByPlaceholder('role (optional)').fill('lead');
	await circles.getByRole('button', { name: 'Join', exact: true }).click();
	// Kept, it stands among the circles' chips — dashed, until it is sent.
	const circleChips = page.getByTestId('identity-facts').locator('[data-fact="circles"]');
	await expect(circleChips.locator('li[data-outbox-state]')).toContainText(
		'Offline Walkers · lead'
	);

	const sent = nextSending(page);
	await context.setOffline(false);
	await sent;
	await page.reload();
	// The chips Stella now has, not the kept ones — those carry their outbox state.
	const stored = (row: string, text: string) =>
		page.locator(`section[data-row="${row}"] li:not([data-outbox-state])`, { hasText: text });
	await expect(stored('Tags', 'offline-choir')).toBeVisible();
	await expect(
		circleChips.locator('li:not([data-outbox-state])', { hasText: 'Offline Walkers' })
	).toBeVisible();
	await expect(page.locator('li[data-outbox-state]')).toHaveCount(0);
});

test('keeps a relationship offline and sends it when back online', async ({ page, context }) => {
	await addPerson(page, 'Offlina', 'Testerin');
	await context.setOffline(true);

	await page.getByRole('button', { name: 'Add relationship' }).click();
	const form = page.locator('form[action="?/addRelationship"]');
	await form.locator('select[name=typeChoice]').selectOption({ label: 'Friend of' });
	await pickPerson(form.getByLabel('Person'), 'Corinne Keller');
	await form.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(page.getByTestId('kept-links').locator('li')).toContainText(
		'Friend of Corinne Keller'
	);

	await context.setOffline(false);
	await expect(page.getByTestId('kept-links')).toHaveCount(0);
	await page.reload();
	await expect(
		page
			.locator('#section-relationships')
			.getByRole('link', { name: 'Corinne Keller', exact: true })
	).toBeVisible();
});

test('keeps a new person offline, stays ready for the next, and adds them when back', async ({
	page,
	context
}) => {
	// Online, *Add person* still opens the new page.
	await addPerson(page, 'Onlino', 'Vogelsang');

	await page.goto('/contacts/new');
	await context.setOffline(true);
	await page.getByLabel('First name').fill('Offlino');
	await page.getByLabel('Last name').fill('Vogelsang');
	await page.getByRole('button', { name: 'Add person' }).last().click();
	await expect(
		page.getByRole('status').filter({ hasText: 'Offlino Vogelsang is kept on this device' })
	).toBeVisible();
	await expect(page.getByLabel('First name')).toHaveValue('');

	const sent = nextSending(page);
	await context.setOffline(false);
	await sent;
	await page.goto('/');
	await expect(page.getByTestId('outbox')).toHaveCount(0);
	await openPerson(page, /Offlino Vogelsang/);
	await expect(page.getByRole('heading', { name: 'Offlino Vogelsang' })).toBeVisible();
});
