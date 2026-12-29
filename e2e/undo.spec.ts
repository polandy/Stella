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

test('a Back with the toast standing removes the thing and lands one page back, however late the router steps forward', async ({
	page
}, testInfo) => {
	// The router answers a held Back with a step forward; it is kept back here until the test lets it go.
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
			if (String(input).includes('?/removeTag')) held.order.push('sent');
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

	await signIn(page);
	// An invented person, so no other spec sees the tag come and go.
	const last = `Backstep${testInfo.repeatEachIndex}`;
	await addPerson(page, 'Ottilie', last);
	await addTag(page, 'Zzz-back-undo');
	await openPerson(page, new RegExp(`Ottilie ${last}`));
	const person = new URL(page.url()).pathname;
	const tags = await profileRow(page, 'Tags');
	await tags.getByRole('button', { name: 'Remove tag Zzz-back-undo' }).click();
	await expect(page.getByTestId('toast-undo')).toBeVisible();

	const sent = page.waitForRequest((request) => request.url().includes('?/removeTag'));
	await page.evaluate(() => history.back());
	const held = await page.evaluateHandle(() => window.heldForward);
	await expect.poll(() => held.evaluate(({ letGo }) => letGo !== null)).toBe(true);
	await held.evaluate(({ letGo }) => letGo?.());

	// A form action is relative: sent from the other page's address, it would remove nothing.
	expect(new URL((await sent).url()).pathname).toBe(person);
	await expect(page).toHaveURL(/\/contacts$/);
	await expect(page.getByTestId('people-directory')).toBeVisible();
	expect(await held.evaluate(({ order }) => order)).toEqual(['forward', 'sent', 'repeat']);
	await openPerson(page, new RegExp(`Ottilie ${last}`));
	await expect(page.getByText('Zzz-back-undo')).toHaveCount(0);
});
