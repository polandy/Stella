import { expect, test, type Page } from './test';
import { AUTH_STATE_PATH } from './auth-state';
import {
	addPerson,
	mention,
	onlineWhileShut,
	openPerson,
	recordAction,
	shutStella,
	signIn
} from './app';

// Keeping a moment for later (docs/dev/02 §2.18.1); service workers are blocked, so `setOffline` fails the save; `online` and a reload trigger the send. Each photo case has its own person.

const composerSave = (page: Page) => page.getByRole('button', { name: /^Save/ });
const kept = (page: Page) => page.getByTestId('outbox').locator('article');
const inStream = (page: Page, text: string) => page.getByTestId('stream').getByText(text);

/** An empty outbox after a reload proves nothing until it is read from the device, so Stella's answer is the signal. */
const nextSending = (page: Page) =>
	page.waitForResponse(
		(response) => response.url().endsWith('/api/commands') && response.request().method() === 'POST'
	);

/** A 1×1 PNG, enough for the browser to downscale and Stella to store. */
const DOT_PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
	'base64'
);

async function keepMoment(page: Page, text: string): Promise<void> {
	await mention(page, 'Lena', /Lena Brunner/);
	await page.getByLabel('What happened?').pressSequentially(text);
	await composerSave(page).click();
	await expect(kept(page).filter({ hasText: text })).toContainText('Not sent yet');
}

test.describe('signed in', () => {
	test.beforeEach(async ({ page }) => {
		await signIn(page);
	});

	test('keeps a moment offline, edits it, and sends the edit when the device is back online', async ({
		page,
		context
	}) => {
		await context.setOffline(true);
		await keepMoment(page, 'fed the ducks at the pond');
		await expect(page.getByLabel('What happened?')).toHaveValue('');

		const forms = page.getByTestId('quick-forms');
		await expect(forms).toBeVisible();
		await kept(page).getByRole('button', { name: 'Edit' }).click();
		const field = page.getByLabel('What happened?');
		await expect(field).toHaveValue(/fed the ducks at the pond/);
		// A moment open for editing offers no forms (docs/dev/02 §2.22.1).
		await expect(forms).toHaveCount(0);
		await field.fill((await field.inputValue()).replace('ducks', 'swans'));
		await composerSave(page).click();
		await expect(kept(page)).toContainText('fed the swans at the pond');
		await expect(kept(page)).toContainText('Not sent yet');

		await context.setOffline(false);
		await expect(inStream(page, 'fed the swans at the pond')).toBeVisible();
		await expect(page.getByTestId('outbox')).toHaveCount(0);
		await expect(inStream(page, 'fed the ducks at the pond')).toHaveCount(0);
	});

	test('discards a kept moment only when asked twice', async ({ page, context }) => {
		await context.setOffline(true);
		await keepMoment(page, 'a moment to throw away');

		await kept(page).getByRole('button', { name: 'Discard' }).click();
		await expect(kept(page)).toContainText('This device holds the only copy.');
		await kept(page).getByRole('button', { name: 'Cancel' }).click();
		await expect(kept(page)).toContainText('a moment to throw away');

		await kept(page).getByRole('button', { name: 'Discard' }).click();
		await kept(page).getByRole('button', { name: 'Discard for good' }).click();
		await expect(page.getByTestId('outbox')).toHaveCount(0);

		// Back online, and nothing arrives: the stream reloaded with the moment still absent.
		await context.setOffline(false);
		await page.reload();
		await expect(page.getByTestId('stream')).toBeVisible();
		await expect(inStream(page, 'a moment to throw away')).toHaveCount(0);
	});

	for (const [width, height] of [
		[412, 915],
		[360, 780]
	]) {
		test(`opens the composer sheet offline on a ${width}px phone and edits the kept moment there`, async ({
			page,
			context
		}) => {
			await page.setViewportSize({ width, height });
			await context.setOffline(true);

			await page.locator('nav a[aria-label="Write a moment"]').click();
			await expect(page.getByTestId('compose-sheet')).toBeVisible();
			await keepMoment(page, `kept from a ${width}px phone`);
			await expect(page.getByTestId('compose-sheet')).toHaveCount(0);

			await kept(page).getByRole('button', { name: 'Edit' }).click();
			await expect(page.getByTestId('compose-sheet')).toBeVisible();
			await expect(page.getByLabel('What happened?')).toHaveValue(
				new RegExp(`kept from a ${width}px phone`)
			);
			await page.getByRole('button', { name: 'Cancel' }).click();
			await expect(page.getByTestId('compose-sheet')).toHaveCount(0);
			await expect(kept(page)).toContainText('Not sent yet');

			await kept(page).getByRole('button', { name: 'Discard' }).click();
			await kept(page).getByRole('button', { name: 'Discard for good' }).click();
			await expect(page.getByTestId('outbox')).toHaveCount(0);
		});
	}

	test('keeps the phone sheet open, with what was typed, when a kept moment is sent meanwhile', async ({
		page,
		context
	}) => {
		const sentText = `sent while another sheet is open ${test.info().repeatEachIndex}`;
		await page.setViewportSize({ width: 390, height: 844 });
		await context.setOffline(true);
		await page.locator('nav a[aria-label="Write a moment"]').click();
		await keepMoment(page, sentText);

		// The sheet is opened by shallow state; the send's page-data reload must not close it.
		await page.locator('nav a[aria-label="Write a moment"]').click();
		await expect(page.getByTestId('compose-sheet')).toBeVisible();
		await page.getByLabel('What happened?').pressSequentially('typed meanwhile');

		const sending = nextSending(page);
		await context.setOffline(false);
		await sending;
		// The reload lands while the sheet is open: the sent moment is in the stream beneath it.
		await expect(inStream(page, sentText).first()).toBeAttached();
		await expect(page.getByTestId('outbox')).toHaveCount(0);
		await expect(page.getByTestId('compose-sheet')).toBeVisible();
		await expect(page.getByLabel('What happened?')).toHaveValue('typed meanwhile');
	});

	test('keeps a moment with its photo offline and sends both when the app opens again', async ({
		page,
		context
	}) => {
		await addPerson(page, 'Fotina', 'Vogelsang');
		await signIn(page);
		await context.setOffline(true);
		await mention(page, 'Fotina', /Fotina Vogelsang/);
		await page.getByLabel('What happened?').pressSequentially('a photo kept for later');
		await page
			.locator('input[type=file][accept="image/*"]')
			.setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: DOT_PNG });
		await composerSave(page).click();
		await expect(kept(page)).toContainText('a photo kept for later');
		await expect(kept(page)).toContainText('1 photo');

		await context.setOffline(false);
		await page.reload();
		// Only an arrived moment is in the stream, and its photo only once that has arrived too.
		const sent = page
			.getByTestId('stream')
			.locator('article', { hasText: 'a photo kept for later' });
		await expect(sent.locator('img')).toHaveCount(1);
		await expect(page.getByTestId('outbox')).toHaveCount(0);
	});

	test('refuses a kept photo the server turns away as too large, instead of keeping it waiting', async ({
		page,
		context
	}) => {
		await addPerson(page, 'Grossa', 'Vogelsang');
		await signIn(page);
		await context.setOffline(true);
		await mention(page, 'Grossa', /Grossa Vogelsang/);
		await page.getByLabel('What happened?').pressSequentially('a photo over the request cap');
		await page
			.locator('input[type=file][accept="image/*"]')
			.setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: DOT_PNG });
		await composerSave(page).click();
		await expect(kept(page)).toContainText('1 photo');

		// What adapter-node answers past BODY_SIZE_LIMIT; the route answering shows the upload was tried.
		const turnedAway = new Promise<void>((resolve) => {
			void page.route('**/api/commands/photo', async (route) => {
				await route.fulfill({ status: 413, body: 'Payload Too Large' });
				resolve();
			});
		});
		await context.setOffline(false);
		await turnedAway;

		await expect(kept(page)).toHaveAttribute('data-outbox-state', 'refused');
		await expect(kept(page).getByText('Could not send a photo', { exact: true })).toBeVisible();
		await expect(kept(page)).toContainText(
			'Too large for this Stella server. Whoever runs it can raise BODY_SIZE_LIMIT.'
		);
		await expect(kept(page)).not.toContainText('Photos not sent yet');
		await expect(kept(page)).not.toContainText('Not sent yet');

		// Still refused, with its reason, when the app opens again, until it is discarded.
		await page.reload();
		await expect(kept(page)).toHaveAttribute('data-outbox-state', 'refused');
		await expect(kept(page)).toContainText('Too large for this Stella server.');
		await kept(page).getByRole('button', { name: 'Discard' }).click();
		await kept(page).getByRole('button', { name: 'Discard for good' }).click();
		await expect(page.getByTestId('outbox')).toHaveCount(0);
		await page.unroute('**/api/commands/photo');
	});

	test('saves a moment with a photo online without keeping anything', async ({ page }) => {
		await addPerson(page, 'Pixelia', 'Vogelsang');
		await signIn(page);
		await mention(page, 'Pixelia', /Pixelia Vogelsang/);
		await page.getByLabel('What happened?').pressSequentially('a photo saved straight away');
		await page
			.locator('input[type=file][accept="image/*"]')
			.setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: DOT_PNG });
		await composerSave(page).click();

		const sent = page
			.getByTestId('stream')
			.locator('article', { hasText: 'a photo saved straight away' });
		await expect(sent.locator('img')).toHaveCount(1);
		await expect(page.getByTestId('outbox')).toHaveCount(0);
	});

	test('saves a kept moment once, even when the answer to its first sending was lost', async ({
		page,
		context
	}) => {
		const text = `sent once despite a lost answer ${test.info().repeatEachIndex}`;
		await context.setOffline(true);
		await keepMoment(page, text);

		// Stella receives and applies the batch; the answer never reaches the page.
		const applied = new Promise<void>((resolve) => {
			void page.route('**/api/commands', async (route) => {
				await route.fetch();
				await route.abort();
				resolve();
			});
		});
		await context.setOffline(false);
		await applied;
		await expect(kept(page)).toHaveAttribute('data-outbox-state', 'pending');

		// Sent again when the app opens: recognised by its name, not stored a second time.
		const resent = nextSending(page);
		await page.unroute('**/api/commands');
		await page.reload();
		const { answers } = (await (await resent).json()) as { answers: { status: string }[] };
		expect(answers.map((answer) => answer.status)).toEqual(['applied']);
		await expect(page.getByTestId('outbox')).toHaveCount(0);
		await page.reload();
		await expect(inStream(page, text)).toHaveCount(1);
	});

	test('refuses an edit made after the answer to its first sending was lost, instead of dropping it', async ({
		page,
		context
	}) => {
		await context.setOffline(true);
		await keepMoment(page, 'walked to the old mill');

		// Stella applies the first version; the answer never reaches the page.
		const applied = new Promise<void>((resolve) => {
			void page.route('**/api/commands', async (route) => {
				await route.fetch();
				await route.abort();
				resolve();
			});
		});
		await context.setOffline(false);
		await applied;
		await expect(kept(page)).toHaveAttribute('data-outbox-state', 'pending');

		// Edited offline while still waiting: Stella holds the old version under the same name.
		await context.setOffline(true);
		await page.unroute('**/api/commands');
		await kept(page).getByRole('button', { name: 'Edit' }).click();
		const field = page.getByLabel('What happened?');
		await expect(field).toHaveValue(/walked to the old mill/);
		await field.fill((await field.inputValue()).replace('old mill', 'new bridge'));
		await composerSave(page).click();
		await expect(kept(page)).toContainText('walked to the new bridge');

		// Sent again, recognised as already applied: the change did not arrive, and the page says so.
		await context.setOffline(false);
		await expect(kept(page)).toHaveAttribute('data-outbox-state', 'refused');
		await expect(kept(page)).toContainText('Could not send');
		await expect(kept(page)).toContainText('Stella already had this from before your change');
		await expect(kept(page)).toContainText('walked to the new bridge');

		// Edit and save sends the change as well.
		await kept(page).getByRole('button', { name: 'Edit' }).click();
		await composerSave(page).click();
		await expect(page.getByTestId('outbox')).toHaveCount(0);
		await expect(inStream(page, 'walked to the new bridge')).toBeVisible();
		await expect(inStream(page, 'walked to the old mill')).toBeVisible();
	});

	test('keeps a moment Stella refuses on arrival as could-not-send, with the reason', async ({
		page,
		context,
		browser
	}, testInfo) => {
		await addPerson(page, 'Refusa', 'Wendt');
		await signIn(page);
		await context.setOffline(true);
		await mention(page, 'Refusa', /Refusa Wendt/);
		await page.getByLabel('What happened?').pressSequentially('about someone deleted meanwhile');
		await composerSave(page).click();
		await expect(kept(page)).toContainText('Not sent yet');

		// Meanwhile, elsewhere and online, Refusa is deleted.
		const elsewhere = await browser.newContext({
			baseURL: testInfo.project.use.baseURL,
			storageState: AUTH_STATE_PATH,
			serviceWorkers: 'block'
		});
		const other = await elsewhere.newPage();
		await signIn(other);
		await openPerson(other, /Refusa Wendt/);
		await recordAction(other, 'Delete for good');
		await other.getByRole('button', { name: 'Delete Refusa Wendt' }).click();
		await expect(other.getByRole('heading', { name: 'People' })).toBeVisible();
		await elsewhere.close();

		await context.setOffline(false);
		await expect(kept(page)).toHaveAttribute('data-outbox-state', 'refused');
		await expect(kept(page)).toContainText('Could not send');
		await expect(kept(page)).toContainText('about someone deleted meanwhile');
		// With Refusa gone the moment mentions nobody Stella knows, and that is what it says.
		await expect(kept(page)).toContainText('Mention at least one person with @');

		// Not dropped: it survives the app opening again, until it is discarded.
		await page.reload();
		await expect(kept(page)).toContainText('Could not send');
		await kept(page).getByRole('button', { name: 'Discard' }).click();
		await kept(page).getByRole('button', { name: 'Discard for good' }).click();
		await expect(page.getByTestId('outbox')).toHaveCount(0);
	});
});

test.describe('signing out', () => {
	// Its own session, so signing out cannot end the stored one the other specs start from.
	test.use({ storageState: { cookies: [], origins: [] } });

	test('asks before signing out with an unsent moment, keeps it, and sends it at the next sign-in', async ({
		page,
		context
	}) => {
		// One text per repeat, ending in a full stop so run 1 is not found in run 10.
		const text = `kept across a sign-out, run ${test.info().repeatEachIndex}.`;
		await signIn(page);
		await shutStella(page);
		await context.setOffline(true);
		await keepMoment(page, text);

		await page.getByText('Demo Admin').first().click();
		await page.getByRole('button', { name: 'Sign out' }).click();
		await expect(page.getByRole('alertdialog')).toContainText('1 moment has not been sent yet');

		// Online with the way to Stella shut, so the moment must survive the sign-out.
		await onlineWhileShut(page);
		await page.getByRole('button', { name: 'Keep and sign out' }).click();
		await expect(page).toHaveURL(/login/);

		await page.unroute('**/api/commands');
		await signIn(page);
		await expect(inStream(page, text)).toBeVisible();
		await expect(page.getByTestId('outbox')).toHaveCount(0);
	});
});
