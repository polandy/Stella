import {
	expect,
	FIXED_NOW,
	test,
	type BrowserContext,
	type Locator,
	type Page,
	type Route
} from './test';
import { FAILURE_SPACING_MS, STUCK_AFTER_FAILURES } from '../src/lib/pwa/outbox-failures';
import { addPerson, mention, signIn } from './app';
import { expectFitsWidth, FITTED_SIZES } from './width';

// A kept entry the server keeps failing on (docs/dev/02 §2.18.2).

test.use({ shiftedDate: false });

// A kept moment that keeps failing gets stuck (docs/dev/02 §2.18.2); the route fails only its batch, and the page clock jumps a spacing between rounds.

/** A 1×1 PNG, enough for the browser to downscale and Stella to store. */
const DOT_PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
	'base64'
);
const DOOMED = 'the save Stella keeps failing on';
const kept = (page: Page) => page.getByTestId('outbox').locator('article');
const inStream = (page: Page, text: string) => page.getByTestId('stream').getByText(text);

let failures = 0;
test.beforeEach(() => {
	failures = 0;
});

async function failDoomed(route: Route): Promise<void> {
	const { commands } = route.request().postDataJSON() as { commands: { id: string }[] };
	if (!JSON.stringify(commands).includes(DOOMED)) return route.continue();
	failures++;
	await route.fulfill({
		json: { answers: commands.map((command) => ({ id: command.id, status: 'failed' })) }
	});
}

/** A round may send twice (`online` and the reachability check); resends fall in one spacing and count once. */
async function failRounds(
	page: Page,
	context: BrowserContext,
	rounds: number,
	item: Locator = kept(page)
): Promise<void> {
	let now = await page.evaluate(() => Date.now());
	for (let round = 1; round <= rounds; round++) {
		await expect(item).not.toHaveAttribute('data-outbox-state', 'sending');
		await context.setOffline(true);
		// A failure lands a little after the clock moved: a second's slack keeps the next a spacing on.
		now += FAILURE_SPACING_MS + 1_000;
		await page.clock.setSystemTime(now);
		const before = failures;
		await context.setOffline(false);
		await expect.poll(() => failures).toBeGreaterThan(before);
	}
	await expect(item).not.toHaveAttribute('data-outbox-state', 'sending');
}

async function writeMoment(page: Page, text: string): Promise<void> {
	await mention(page, 'Lena', /Lena Brunner/);
	await page.getByLabel('What happened?').pressSequentially(text);
	await page.getByRole('button', { name: /^Save/ }).click();
}

test('a moment Stella keeps failing on gets stuck, lets later saves through, and goes once edited', async ({
	page,
	context
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	await page.route('**/api/commands', failDoomed);

	await writeMoment(page, DOOMED);
	await expect(kept(page)).toContainText('Not sent yet');
	expect(failures).toBe(1);

	await failRounds(page, context, STUCK_AFTER_FAILURES - 2);
	await expect(kept(page)).toHaveAttribute('data-outbox-state', 'pending');
	await failRounds(page, context, 1);
	await expect(kept(page)).toHaveAttribute('data-outbox-state', 'stuck');
	await expect(kept(page)).toContainText('Stuck');
	await expect(kept(page)).toContainText('Edit it to try again, or discard it.');

	// Stuck, it is not sent again and no longer holds up what is saved after it.
	const sentSoFar = failures;
	await writeMoment(page, 'saved after the stuck one');
	await expect(inStream(page, 'saved after the stuck one')).toBeVisible();
	expect(failures).toBe(sentSoFar);

	// Edited, it is sent again; Stella takes it this time.
	await page.unroute('**/api/commands');
	await kept(page).getByRole('button', { name: 'Edit' }).click();
	const field = page.getByLabel('What happened?');
	await expect(field).toHaveValue(new RegExp(DOOMED));
	await field.fill((await field.inputValue()).replace('keeps failing on', 'took in the end'));
	await page.getByRole('button', { name: /^Save/ }).click();
	await expect(inStream(page, 'the save Stella took in the end')).toBeVisible();
	await expect(page.getByTestId('outbox')).toHaveCount(0);
});

test('a stuck moment is discarded when asked twice', async ({ page, context }) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	await page.route('**/api/commands', failDoomed);
	await writeMoment(page, DOOMED);
	await expect(kept(page)).toContainText('Not sent yet');

	await failRounds(page, context, STUCK_AFTER_FAILURES - 1);
	await expect(kept(page)).toHaveAttribute('data-outbox-state', 'stuck');

	await kept(page).getByRole('button', { name: 'Discard' }).click();
	await kept(page).getByRole('button', { name: 'Discard for good' }).click();
	await expect(page.getByTestId('outbox')).toHaveCount(0);
});

test('a photo Stella keeps failing on gets stuck, and the photo of a later moment goes', async ({
	page,
	context
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	// A person and texts per repeat, so `--repeat-each` finds only its own.
	const run = 'abcdefghijklmnopqrstuvwxyz'[test.info().repeatEachIndex % 26];
	const [stays, goes] = [`the photo that stays, ${run}`, `the photo that goes, ${run}`];
	await addPerson(page, `Fotostau${run}`, 'Vogelsang');
	await signIn(page);

	// Fails every photo of the first moment uploaded, and lets the others through.
	let doomed: string | undefined;
	await page.route('**/api/commands/photo', async (route) => {
		const form = route.request().postDataBuffer()?.toString('latin1') ?? '';
		const parent = /name="parentId"\r\n\r\n(\w+)/.exec(form)?.[1];
		doomed ??= parent;
		if (parent !== doomed) return route.continue();
		failures++;
		await route.fulfill({ json: { answer: { id: 'photo', status: 'failed' } } });
	});
	await context.setOffline(true);
	for (const text of [stays, goes]) {
		await mention(page, `Fotostau${run}`, new RegExp(`Fotostau${run} Vogelsang`));
		await page.getByLabel('What happened?').pressSequentially(text);
		await page
			.locator('input[type=file][accept="image/*"]')
			.setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: DOT_PNG });
		await page.getByRole('button', { name: /^Save/ }).click();
		await expect(kept(page).filter({ hasText: text })).toContainText('1 photo');
	}

	const staying = kept(page).filter({ hasText: stays });
	await failRounds(page, context, STUCK_AFTER_FAILURES, staying);
	await expect(staying).toHaveAttribute('data-outbox-state', 'stuck');
	await expect(staying).toContainText('Stuck');
	await expect(staying).toContainText('Stella could not save the photos');
	const shownAt = page.viewportSize();
	for (const size of FITTED_SIZES) {
		await page.setViewportSize(size);
		await expect(staying).toBeVisible();
		await expectFitsWidth(page);
	}
	if (shownAt) await page.setViewportSize(shownAt);

	// Any later round reaches the photo behind it.
	await context.setOffline(true);
	await context.setOffline(false);
	const sent = page.getByTestId('stream').locator('article', { hasText: goes });
	await expect(sent.locator('img')).toHaveCount(1);
	await expect(kept(page)).toHaveCount(1);
});
