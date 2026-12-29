import { expect, test, type Page } from './test';
import {
	addPerson,
	factEditor,
	fillDate,
	onlineWhileShut,
	profileRow,
	shutStella,
	signIn
} from './app';

// A person's additions kept while Stella is out of reach (docs/dev/02 §2.18.1, §2.20; docs/dev/04 ADR-076); service workers are blocked, so `setOffline` fails the save, and each case has its own person.

/** Stella's answer to the next sending of the outbox (see `offline-capture.spec.ts`). */
const nextSending = (page: Page) =>
	page.waitForResponse(
		(response) => response.url().endsWith('/api/commands') && response.request().method() === 'POST'
	);

/** A 1×1 PNG, enough for the browser to downscale and Stella to store. */
const DOT_PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
	'base64'
);
const dot = (name: string) => ({ name, mimeType: 'image/png', buffer: DOT_PNG });

/** From a person's page to their journal, with the composer open. */
async function openJournal(page: Page): Promise<void> {
	await page.getByRole('link', { name: 'Open journal' }).click();
	await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible();
	await page.getByRole('button', { name: 'Write a moment' }).click();
}

async function writeEntry(page: Page, body: string): Promise<void> {
	await page.getByRole('textbox', { name: 'Moment', exact: true }).fill(body);
	await page.getByRole('button', { name: 'Save moment' }).click();
}

/** Changes what this device holds as another tab would, unseen by the page. */
const changedElsewhere = (page: Page, change: 'sending' | 'removed') =>
	page.evaluate(
		(change) =>
			new Promise<void>((resolve, reject) => {
				const open = indexedDB.open('stella-outbox', 1);
				open.onerror = () => reject(open.error);
				open.onsuccess = () => {
					const tx = open.result.transaction('outbox', 'readwrite');
					const store = tx.objectStore('outbox');
					const read = store.get('items');
					read.onsuccess = () => {
						const items = read.result as { state: string }[];
						store.put(
							change === 'removed' ? [] : items.map((i) => ({ ...i, state: 'sending' })),
							'items'
						);
					};
					tx.oncomplete = () => {
						open.result.close();
						resolve();
					};
					tx.onerror = () => reject(tx.error);
				};
			}),
		change
	);

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('keeps a contact detail and a date offline as dashed chips, and sends them when back', async ({
	page,
	context
}) => {
	await addPerson(page, 'Feldina', 'Vogelsang');
	const personPage = page.url();
	await shutStella(page);
	await context.setOffline(true);

	const contact = await profileRow(page, 'Contact');
	await contact.getByRole('button', { name: 'Add' }).click();
	await contact.getByLabel('Kind').selectOption({ label: 'Phone' });
	await contact.getByPlaceholder('Value').fill('+41 79 555 01 23');
	await contact.getByRole('button', { name: 'Add', exact: true }).last().click();
	await expect(page.getByTestId('kept-fields').locator('li')).toContainText(
		'Phone · +41 79 555 01 23'
	);

	const dates = await factEditor(page, 'dates');
	await dates.getByRole('button', { name: 'Add a date' }).click();
	await dates.getByLabel('Kind').selectOption({ label: 'Anniversary' });
	await fillDate(dates, 'Day', '2011-06-18');
	await dates.getByRole('button', { name: 'Add', exact: true }).last().click();
	await expect(page.getByTestId('kept-dates').locator('li')).toContainText('Anniversary');

	// Also on Home, saying whom they are about — seen there while the way to Stella is held shut.
	await onlineWhileShut(page);
	await page.goto('/');
	const outbox = page.getByTestId('outbox');
	await expect(outbox).toContainText('contact detail for Feldina Vogelsang');
	await expect(outbox).toContainText('date for Feldina Vogelsang');

	const sent = nextSending(page);
	await page.unroute('**/api/commands');
	await page.reload();
	await sent;
	await expect(outbox).toHaveCount(0);
	await page.goto(personPage);
	await expect((await profileRow(page, 'Contact')).getByText('+41 79 555 01 23')).toBeVisible();
	await expect(page.getByTestId('identity-facts')).toContainText('Anniversary');
	await expect(page.locator('li[data-outbox-state]')).toHaveCount(0);
});

test('keeps a journal entry offline above the timeline, and sends it with its photo when back', async ({
	page,
	context
}) => {
	await addPerson(page, 'Journa', 'Vogelsang');
	await openJournal(page);
	await context.setOffline(true);

	// With Immich on, the photo button is a menu (docs/dev/02 §2.24.9); the device needs no connection.
	await page.getByRole('button', { name: 'Add photos' }).click();
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('menuitem', { name: 'From this device' }).click();
	await (await chooser).setFiles([dot('kept-entry.png')]);
	await expect(page.getByTestId('picked-photo')).toHaveCount(1);
	await writeEntry(page, 'a kept entry from the mountain hut');
	const kept = page.getByTestId('kept-entries').locator('li');
	await expect(kept).toContainText('a kept entry from the mountain hut');
	await expect(kept).toContainText('Not sent yet');
	await expect(page.getByRole('button', { name: 'Save moment' })).toHaveCount(0);

	await context.setOffline(false);
	await expect(page.getByTestId('kept-entries')).toHaveCount(0);
	await page.reload();
	const entry = page.locator('article', { hasText: 'a kept entry from the mountain hut' });
	await expect(entry).toBeVisible();
	await expect(entry.locator('img')).toHaveCount(1);
});

test('keeps gallery photos offline, and adds them to the gallery when back', async ({
	page,
	context
}) => {
	await addPerson(page, 'Galeria', 'Vogelsang');
	await context.setOffline(true);

	await page.getByRole('button', { name: 'Add photos' }).click();
	const form = page.locator('#section-photos form');
	await form.locator('input[name=files]').setInputFiles([dot('first.png'), dot('second.png')]);
	await form.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(page.getByTestId('kept-gallery').locator('li')).toContainText('Not sent yet');

	await context.setOffline(false);
	await expect(page.getByTestId('kept-gallery')).toHaveCount(0);
	await page.reload();
	await expect(page.getByTestId('photo-grid').locator('img')).toHaveCount(2);
});

test('adds a second journal entry written on the same day to the first', async ({ page }) => {
	await addPerson(page, 'Doppla', 'Vogelsang');
	await openJournal(page);
	await writeEntry(page, 'the morning at the lake');
	const days = page.locator('article');
	await expect(days).toHaveCount(1);
	await expect(days).toContainText('the morning at the lake');

	await page.getByRole('button', { name: 'Write a moment' }).click();
	await writeEntry(page, 'the evening by the fire');
	await expect(days).toContainText('the evening by the fire');
	await expect(days).toHaveCount(1);
	await expect(days).toContainText('the morning at the lake');
});

test('shows why Stella refused a date, keeps what was typed, and saves it once named', async ({
	page
}) => {
	await addPerson(page, 'Datina', 'Vogelsang');

	const dates = await factEditor(page, 'dates');
	await dates.getByRole('button', { name: 'Add a date' }).click();
	await dates.getByLabel('Kind').selectOption({ label: 'Custom' });
	await fillDate(dates, 'Day', '2019-09-07');
	await dates.getByRole('button', { name: 'Add', exact: true }).last().click();
	await expect(dates).toContainText('Give the date a name so it means something later.');
	await expect(dates.getByLabel('Kind')).toHaveValue('custom');
	await expect(
		dates.getByRole('group', { name: 'Day' }).getByLabel('Year', { exact: true })
	).toHaveValue('2019');
	// A refusal is not kept for later.
	await expect(page.getByTestId('kept-dates')).toHaveCount(0);

	await dates.getByLabel('Name (for custom)').fill('First climb');
	await dates.getByRole('button', { name: 'Add', exact: true }).last().click();
	await expect(dates.getByText('First climb')).toBeVisible();
	await expect(dates).not.toContainText('Give the date a name');
});

test('says why a kept entry that is already being sent is not discarded', async ({
	page,
	context
}) => {
	await addPerson(page, 'Sendra', 'Vogelsang');
	await shutStella(page);
	await context.setOffline(true);
	const tags = await profileRow(page, 'Tags');
	await tags.getByRole('button', { name: 'Add' }).click();
	await tags.getByPlaceholder('Tag name').fill('Zzz-on-its-way');
	await tags.getByRole('button', { name: 'Add', exact: true }).last().click();
	const chip = page.locator('li[data-outbox-state]', { hasText: 'Zzz-on-its-way' });
	await expect(chip).toHaveAttribute('data-outbox-state', 'pending');
	await changedElsewhere(page, 'sending');

	await chip.getByRole('button', { name: 'Discard “Zzz-on-its-way”' }).click();

	await expect(page.getByTestId('toasts')).toContainText(
		'This is being sent right now and can no longer be discarded here.'
	);
	await expect(chip).toHaveAttribute('data-outbox-state', 'sending');
});

test('says the same when *Discard for good* comes too late', async ({ page, context }) => {
	await addPerson(page, 'Spaeta', 'Vogelsang');
	await shutStella(page);
	await context.setOffline(true);
	await page.getByRole('button', { name: 'Add note' }).click();
	await page.getByRole('textbox', { name: 'Note' }).fill('Likes quince jam');
	await page.getByRole('button', { name: 'Add note' }).click();
	const kept = page.locator('article[data-outbox-state]', { hasText: 'Likes quince jam' });
	await kept.getByRole('button', { name: 'Discard' }).click();
	await changedElsewhere(page, 'sending');

	await kept.getByRole('button', { name: 'Discard for good' }).click();

	await expect(page.getByTestId('toasts')).toContainText(
		'This is being sent right now and can no longer be discarded here.'
	);
	await expect(kept).toHaveAttribute('data-outbox-state', 'sending');
});

test('says an entry the device no longer holds may have been sent', async ({ page, context }) => {
	await addPerson(page, 'Goneva', 'Vogelsang');
	await shutStella(page);
	await context.setOffline(true);
	const tags = await profileRow(page, 'Tags');
	await tags.getByRole('button', { name: 'Add' }).click();
	await tags.getByPlaceholder('Tag name').fill('Zzz-gone');
	await tags.getByRole('button', { name: 'Add', exact: true }).last().click();
	const chip = page.locator('li[data-outbox-state]', { hasText: 'Zzz-gone' });
	await expect(chip).toHaveAttribute('data-outbox-state', 'pending');
	await changedElsewhere(page, 'removed');

	await chip.getByRole('button', { name: 'Discard “Zzz-gone”' }).click();

	await expect(page.getByTestId('toasts')).toContainText(
		'This is no longer kept on this device. It may have been sent already.'
	);
	await expect(chip).toHaveCount(0);
});
