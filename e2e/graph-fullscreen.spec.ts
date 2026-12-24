import { devices, expect, test } from './test';
import { enlargeMap, signIn } from './app';
import { settled } from './graph-canvas';

// Touch full screen is an app overlay (docs/dev/05 §5.8), since iOS reads a drag in the Fullscreen API as dismiss; keyed off the iPad user agent, hence the borrowed one.
test.use({ hasTouch: true, userAgent: devices['iPad Pro 11'].userAgent });

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('full screen on touch is an app overlay covering the viewport, not a modal dialog, and a pan does not leave it', async ({
	page
}) => {
	await page.goto('/graph?center=demo-c-hans&full=1');
	const canvas = page.locator('canvas').first();
	await expect(canvas).toBeVisible();

	await page.getByRole('button', { name: 'Full screen' }).click();

	// A fixed region over the page, not a modal dialog: nothing behind it is made inert.
	const overlay = page.getByTestId('graph-frame');
	await expect(overlay).toHaveCSS('position', 'fixed');
	await expect(page.getByRole('dialog')).toHaveCount(0);
	const box = await overlay.boundingBox();
	const viewport = page.viewportSize();
	if (!box || !viewport) throw new Error('the full screen overlay has no layout');
	expect(box).toEqual({ x: 0, y: 0, width: viewport.width, height: viewport.height });

	// A pan is the gesture native full screen would read as "leave"; the overlay must not clear on it.
	const canvasBox = await canvas.boundingBox();
	if (!canvasBox) throw new Error('the canvas has no layout');
	const startX = canvasBox.x + canvasBox.width / 2;
	const startY = canvasBox.y + canvasBox.height / 3;
	await page.mouse.move(startX, startY);
	await page.mouse.down();
	await page.mouse.move(startX, startY + canvasBox.height / 2, { steps: 8 });
	await page.mouse.up();
	await expect(overlay).toBeVisible();

	await page.getByRole('button', { name: 'Leave full screen' }).click();
	await expect(overlay).toHaveCSS('position', 'relative');
});

// The first Escape lets go of the selection; only the next leaves full screen.
test('Escape on the map lets go of the selection first, and leaves full screen after', async ({
	page
}) => {
	await page.goto('/graph?center=demo-c-hans&full=1');
	const canvas = page.getByRole('application', { name: 'Relationship map' });
	await expect(canvas).toBeVisible();
	await settled(page);

	await page.getByRole('button', { name: 'Full screen' }).click();
	const overlay = page.getByTestId('graph-frame');
	await expect(overlay).toHaveCSS('position', 'fixed');

	// Tabbed onto, as a keyboard arrives; the explorer opens with the centre selected.
	await page.getByLabel('Find a person', { exact: true }).focus();
	await page.keyboard.press('Shift+Tab');
	await expect(canvas).toBeFocused();
	const announcement = page.locator('[role="application"] ~ p[aria-live="polite"]');
	await expect(announcement).toHaveText(/^Hans Brunner.*, selected$/);

	await page.keyboard.press('Escape');
	await expect(announcement).toHaveText(/^Hans Brunner(?!.*, selected$)/);
	await expect(overlay).toHaveCSS('position', 'fixed');

	await page.keyboard.press('Escape');
	await expect(overlay).toHaveCSS('position', 'relative');
	await expect(page.getByRole('button', { name: 'Full screen' })).toBeVisible();
});

// The lock must land on the shell's inner scroller, not `document.body`; Safari's chaining itself cannot be reproduced here.
test('touch full screen locks the page’s real scroll container, not document.body', async ({
	page
}) => {
	await page.goto('/contacts/demo-c-lena');
	await enlargeMap(page);
	const map = page.getByRole('group', { name: 'The people around Lena Brunner' });
	await expect(map.locator('canvas').first()).toBeVisible();
	await map.scrollIntoViewIfNeeded();
	await settled(page);

	// Found by overflowing content, not overflow-y: the lock itself sets that to `hidden`.
	const lockState = () =>
		page.evaluate(() => {
			const el: HTMLElement | null = document.querySelector('canvas');
			for (let node = el?.parentElement ?? null; node; node = node.parentElement) {
				if (node.scrollHeight > node.clientHeight) {
					return {
						scrollerLocked: getComputedStyle(node).overflow === 'hidden',
						bodyLocked: getComputedStyle(document.body).overflow === 'hidden'
					};
				}
			}
			return null;
		});

	expect(await lockState()).toEqual({ scrollerLocked: false, bodyLocked: false });

	await map.getByRole('button', { name: 'Full screen' }).click();
	const frame = page.getByTestId('graph-frame');
	await expect(frame).toHaveCSS('position', 'fixed');
	expect(await lockState()).toEqual({ scrollerLocked: true, bodyLocked: false });

	await page.getByRole('button', { name: 'Leave full screen' }).click();
	await expect(frame).toHaveCSS('position', 'relative');
	expect(await lockState()).toEqual({ scrollerLocked: false, bodyLocked: false });
});
