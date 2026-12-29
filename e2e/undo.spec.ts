import type { Page } from '@playwright/test';
import { expect, test } from './test';
import { addPerson, addTag, fillDate, openPerson, profileRow, signIn } from './app';

// Removing with undo (docs/dev/02 §2.23, docs/dev/05 §5.7) on a touchpoint the test logs under its own title.

const TITLE = 'Quill call that was logged twice';

test('a removed touchpoint comes back with Undo and is only sent when the page is left', async ({
	page
}) => {
	await signIn(page);
	await openPerson(page, /Rosa Brunner/);

	const panel = page.locator('#section-story');
	await panel.getByRole('button', { name: 'Log contact' }).click();
	await panel.getByLabel('Kind').selectOption('call');
	await fillDate(panel, 'Day', '2026-09-02');
	await panel.getByPlaceholder('What happened? (optional)').fill(TITLE);
	await panel.getByRole('button', { name: 'Log interaction' }).click();

	const timeline = page.getByTestId('story-timeline');
	const item = page.locator('[data-story-item]', { hasText: TITLE });
	await expect(item).toHaveCount(1);

	// Remove: gone at once, the toast offers Undo, nothing has reached the server yet.
	await item.getByRole('button', { name: 'Remove interaction' }).click();
	await expect(timeline).not.toContainText(TITLE);
	const toast = page.getByTestId('toast-undo');
	await expect(toast).toContainText('Interaction removed');

	await toast.getByRole('button', { name: 'Undo' }).click();
	await expect(toast).toHaveCount(0);
	await expect(timeline).toContainText(TITLE);
	await page.reload();
	await expect(page.getByTestId('story-timeline')).toContainText(TITLE);

	// Remove again and leave through a link: the removal is sent before the next screen loads.
	await page
		.locator('[data-story-item]', { hasText: TITLE })
		.getByRole('button', { name: 'Remove interaction' })
		.click();
	await expect(page.getByTestId('toast-undo')).toBeVisible();
	await openPerson(page, /Rosa Brunner/);
	await expect(page.getByTestId('story-timeline')).not.toContainText(TITLE);
	await expect(page.getByTestId('toast-undo')).toHaveCount(0);
});

/** What the case below reads from the page. */
interface HeldForward {
	/** What happened, in order: the router's step forward landed, the removal was sent, the Back was repeated. */
	order: string[];
	/** Lets the router's step forward go, once it was asked for. */
	letGo: (() => void) | null;
}

declare global {
	interface Window {
		heldForward: HeldForward;
	}
}

/** Keeps the router's step forward back until the test lets it go. */
async function holdForward(page: Page): Promise<void> {
	// The router answers a held Back with a step forward.
	await page.addInitScript(() => {
		const go = history.go.bind(history);
		const send = window.fetch.bind(window);
		const held: HeldForward = { order: [], letGo: null };
		window.heldForward = held;
		let isLettingGo = false;
		// Added before the app's own listener, which acts on the same event.
		addEventListener('popstate', () => {
			if (isLettingGo) held.order.push('forward');
			isLettingGo = false;
		});
		window.fetch = (input, init) => {
			if (/\?\/(remove|delete)/.test(String(input))) held.order.push('sent');
			return send(input, init);
		};
		history.go = (delta = 0) => {
			if (delta < 0) {
				held.order.push('repeat');
				return go(delta);
			}
			held.letGo = () => {
				isLettingGo = true;
				go(delta);
			};
		};
	});
}

/** *Back* pressed with a removal's toast standing, the router not yet stepped forward; `sent` is that removal's post. */
async function backHeld(page: Page) {
	await expect(page.getByTestId('toast-undo')).toBeVisible();
	const sent = page.waitForRequest((request) => /\?\/(remove|delete)/.test(request.url()));
	await page.evaluate(() => history.back());
	const held = await page.evaluateHandle(() => window.heldForward);
	await expect.poll(() => held.evaluate(({ letGo }) => letGo !== null)).toBe(true);
	return { sent, held };
}

/** What a closing tab does; an undo window running out sends the same way. */
const closeTab = (page: Page) =>
	page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide')));

/** A tag's removal pressed on an invented person's page, then *Back*, held. */
async function backWithRemovalStanding(page: Page, last: string) {
	await signIn(page);
	// An invented person, so no other spec sees the tag come and go.
	await addPerson(page, 'Ottilie', last);
	await addTag(page, 'Zzz-back-undo');
	await openPerson(page, new RegExp(`Ottilie ${last}`));
	const person = new URL(page.url()).pathname;
	const tags = await profileRow(page, 'Tags');
	await tags.getByRole('button', { name: 'Remove tag Zzz-back-undo' }).click();

	const { sent, held } = await backHeld(page);
	return { person, sent, held };
}

test('a Back with the toast standing removes the thing and lands one page back, however late the router steps forward', async ({
	page
}, testInfo) => {
	await holdForward(page);
	const last = `Backstep${testInfo.repeatEachIndex}`;
	const { person, sent, held } = await backWithRemovalStanding(page, last);
	await held.evaluate(({ letGo }) => letGo?.());

	// A form action is relative: sent from the other page's address, it would remove nothing.
	expect(new URL((await sent).url()).pathname).toBe(person);
	await expect(page).toHaveURL(/\/contacts$/);
	await expect(page.getByTestId('people-directory')).toBeVisible();
	expect(await held.evaluate(({ order }) => order)).toEqual(['forward', 'sent', 'repeat']);
	await openPerson(page, new RegExp(`Ottilie ${last}`));
	await expect(page.getByText('Zzz-back-undo')).toHaveCount(0);
});

test('a removal sent while the router has yet to step forward still posts to its own page', async ({
	page
}, testInfo) => {
	await holdForward(page);
	const last = `Backclose${testInfo.repeatEachIndex}`;
	const { person, sent, held } = await backWithRemovalStanding(page, last);
	await expect(page).toHaveURL(/\/contacts$/);

	await closeTab(page);

	expect(new URL((await sent).url()).pathname).toBe(person);
	expect(await held.evaluate(({ order }) => order)).toEqual(['sent']);
});

test('so does the removal of a contact logged in Activity', async ({ page }, testInfo) => {
	await holdForward(page);
	await signIn(page);
	const last = `Activclose${testInfo.repeatEachIndex}`;
	await addPerson(page, 'Ottilie', last);
	await openPerson(page, new RegExp(`Ottilie ${last}`));
	const person = new URL(page.url()).pathname;
	const panel = page.locator('#section-story');
	await panel.getByRole('button', { name: 'Log contact' }).click();
	await panel.getByPlaceholder('What happened? (optional)').fill('Zzz held call');
	await panel.getByRole('button', { name: 'Log interaction' }).click();
	await expect(page.locator('[data-story-item]', { hasText: 'Zzz held call' })).toBeVisible();
	// Entered again from the list, so that one step back is another page.
	await openPerson(page, new RegExp(`Ottilie ${last}`));
	await page
		.locator('[data-story-item]', { hasText: 'Zzz held call' })
		.getByRole('button', { name: 'Remove interaction' })
		.click();
	const { sent } = await backHeld(page);
	await expect(page).toHaveURL(/\/contacts$/);

	await closeTab(page);

	expect(new URL((await sent).url()).pathname).toBe(person);
});

test('so does the removal of an entry on the journal page', async ({ page }, testInfo) => {
	await holdForward(page);
	await signIn(page);
	const last = `Journclose${testInfo.repeatEachIndex}`;
	await addPerson(page, 'Ottilie', last);
	await openPerson(page, new RegExp(`Ottilie ${last}`));
	await page.getByRole('link', { name: 'Open journal' }).click();
	await expect(page.getByRole('heading', { name: 'Journal' })).toBeVisible();
	const journal = new URL(page.url()).pathname;
	await page.getByRole('button', { name: 'Write a moment' }).click();
	await page.getByRole('textbox', { name: 'Moment', exact: true }).fill('Zzz held entry');
	await page.getByRole('button', { name: 'Save moment' }).click();
	await page.getByRole('button', { name: 'Delete moment' }).click();
	const { sent } = await backHeld(page);
	await expect(page).not.toHaveURL(/\/journal$/);

	await closeTab(page);

	expect(new URL((await sent).url()).pathname).toBe(journal);
});
