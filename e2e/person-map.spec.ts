import { expect, test, type Page } from '@playwright/test';
import { editPeople, enlargeMap, openPerson, pickPerson, signIn } from './app';
import {
	arrangeBy,
	clickNode,
	drawnNode,
	firstClickableNode,
	nodeLabel,
	nodeOwners,
	routedLines,
	ringsOnCanvas,
	filterMenu,
	settled,
	stateOf
} from './graph-canvas';

// The map on a person's page (docs/dev/05 §5.5, §5.8): centred on them, two hops, no household travel controls.

const LENA = 'demo-c-lena';
/** Lena's father: on her page whatever the layout does, so the no-JS case can name him. */
const MARKUS = 'demo-c-markus';
// Linked to nobody by the seed, so she is never already on Lena's map; the link is taken back at the end.
const BETTINA = 'demo-c-bettina';
const BETTINA_NAME = 'Bettina Roth';

/** The embedded explorer, once it has been enlarged out of the preview the server sent. */
const map = (page: Page) => page.getByRole('group', { name: 'The people around Lena Brunner' });

test.describe('on a person’s page', () => {
	test.beforeEach(async ({ page }) => {
		await signIn(page);
		await openPerson(page, /Lena Brunner/);
		await enlargeMap(page);
	});

	test('runs the real explorer, without the controls that are about travelling', async ({
		page
	}) => {
		await expect(map(page).locator('canvas').first()).toBeVisible();

		// No search or travel controls on a one-person map; Circles start hidden as they double the nodes on a card-sized map.
		const pill = map(page).getByRole('button', { name: 'Filter: 5 of 6 kinds of line shown' });
		await expect(pill).toBeVisible();
		const menu = await filterMenu(map(page));
		await expect(menu.getByRole('menuitemcheckbox', { name: 'Family' })).toHaveAttribute(
			'aria-checked',
			'true'
		);
		await expect(menu.getByRole('menuitemcheckbox', { name: 'Circles' })).toHaveAttribute(
			'aria-checked',
			'false'
		);
		await page.keyboard.press('Escape');
		await expect(map(page).getByLabel('Find a person')).toHaveCount(0);
		await expect(map(page).getByRole('button', { name: 'Connection path' })).toHaveCount(0);

		// Nothing selected on arrival, so the peek panel does not cover half the map.
		await expect(map(page).getByRole('complementary')).toHaveCount(0);
	});

	test('the Filter menu stays on the small embedded map, scrolling to its last item', async ({
		page
	}) => {
		// The menu is taller than the map, and its foot must stay reachable (docs/dev/05 §5.8); a narrow window gives the 24 rem enlarged map.
		await page.setViewportSize({ width: 700, height: 915 });
		await page.reload();
		await enlargeMap(page);
		await expect(map(page).locator('canvas').first()).toBeVisible();

		const menu = await filterMenu(map(page));
		const last = menu.getByRole('menuitemcheckbox', { name: /^Group by role/ });
		await last.scrollIntoViewIfNeeded();
		const [mapBox, menuBox, lastBox] = await Promise.all([
			map(page).boundingBox(),
			menu.boundingBox(),
			last.boundingBox()
		]);
		// The menu scrolls, not the map's clipped inside.
		expect(menuBox!.y).toBeGreaterThanOrEqual(mapBox!.y);
		expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(mapBox!.y + mapBox!.height);
		expect(lastBox!.y).toBeGreaterThanOrEqual(menuBox!.y);
		expect(lastBox!.y + lastBox!.height).toBeLessThanOrEqual(menuBox!.y + menuBox!.height);
	});

	test('arranged as a tree, it writes each relative’s role under their name', async ({ page }) => {
		await expect(map(page).locator('canvas').first()).toBeVisible();
		await settled(page);
		await arrangeBy(map(page), 'Tree');
		await settled(page);

		await expect.poll(() => nodeLabel(page, MARKUS)).toMatch(/^Markus.*\nFather$/);
		expect(await routedLines(page)).toBeGreaterThan(0);
	});

	test('a tap lands on the person under it after the page above the map has moved', async ({
		page
	}) => {
		await expect(map(page).locator('canvas').first()).toBeVisible();
		// Flush to the top, so the map is still on screen once the page above it has grown.
		await map(page).evaluate((el) => el.scrollIntoView({ block: 'start' }));
		await settled(page);

		// The canvas learns where it sits when the pointer first crosses it…
		const lena = await drawnNode(page, LENA);
		await page.mouse.move(lena.point!.x, lena.point!.y);
		// Only the page above grows; the spacer goes before the frame, as the live map is absolutely positioned inside it.
		await page.getByTestId('person-map-preview').evaluate((el) => {
			// Otherwise Chrome's scroll anchoring cancels the growth out and the case proves nothing.
			let scroller: HTMLElement | null = el.parentElement;
			while (scroller && !(scroller.scrollHeight > scroller.clientHeight)) {
				scroller = scroller.parentElement;
			}
			if (scroller) scroller.style.overflowAnchor = 'none';
			const spacer = document.createElement('div');
			spacer.style.height = '120px';
			el.parentElement!.insertBefore(spacer, el);
		});

		await clickNode(page, MARKUS);
		await expect(
			map(page).getByRole('complementary').getByText('Markus Brunner', { exact: true })
		).toBeVisible();
	});

	test('a person at the edge of the map is offered the graph, not another hop', async ({
		page
	}) => {
		await expect(map(page).locator('canvas').first()).toBeVisible();
		// Nodes are clicked at window points, so the map must be on screen.
		await map(page).scrollIntoViewIfNeeded();
		await settled(page);

		// Picked from what is drawn in the clear, as the toolbar floats over the drawing.
		const rings = await ringsOnCanvas(page, LENA);
		const oneHop = [...rings]
			.filter(([id, hops]) => hops === 1 && id.startsWith('demo-c-'))
			.map(([id]) => id);
		const nearby = await firstClickableNode(page, oneHop);
		expect(
			nearby,
			`nobody one hop out was clickable: ${JSON.stringify(await nodeOwners(page, oneHop))}`
		).not.toBeNull();

		await clickNode(page, nearby!);
		const peek = map(page).getByRole('complementary');
		const expand = peek.getByRole('button', { name: 'Expand connections' });
		await expect(expand).toBeVisible();
		await expect(peek.getByRole('link', { name: 'Open in the graph' })).toHaveCount(0);

		await expand.click();
		await settled(page);

		// Who that brought along stands two hops out, the edge this map promises.
		await peek.getByRole('button', { name: 'Close' }).click();
		await settled(page);
		const grown = await ringsOnCanvas(page, LENA);
		const edge = await firstClickableNode(
			page,
			[...grown].filter(([id, hops]) => hops === 2 && id.startsWith('demo-c-')).map(([id]) => id)
		);
		expect(edge, 'expanding should have reached two hops out').not.toBeNull();

		await clickNode(page, edge!);
		await expect(peek.getByRole('link', { name: 'Open in the graph' })).toBeVisible();
		await expect(peek.getByRole('button', { name: 'Expand connections' })).toHaveCount(0);
		await expect(peek).toContainText('This is as far as this map goes.');
	});

	test('opening a profile from the panel leaves the next page’s map unselected', async ({
		page
	}) => {
		await expect(map(page).locator('canvas').first()).toBeVisible();
		await map(page).scrollIntoViewIfNeeded();
		await settled(page);

		const rings = await ringsOnCanvas(page, LENA);
		const oneHop = [...rings]
			.filter(([id, hops]) => hops === 1 && id.startsWith('demo-c-'))
			.map(([id]) => id);
		const nearby = await firstClickableNode(page, oneHop);
		expect(
			nearby,
			`nobody one hop out was clickable: ${JSON.stringify(await nodeOwners(page, oneHop))}`
		).not.toBeNull();

		await clickNode(page, nearby!);
		await expect(map(page).getByRole('complementary')).toBeVisible();
		await map(page).getByRole('link', { name: 'Open profile' }).click();

		// A carried-over explorer would still show the old panel over somebody else's neighbourhood.
		await expect(page).toHaveURL(new RegExp(`/contacts/${nearby}$`));
		await enlargeMap(page);
		const theirs = page.getByRole('group', { name: /^The people around / });
		await expect(theirs.locator('canvas').first()).toBeVisible();
		await settled(page);
		await expect(theirs.getByRole('complementary')).toHaveCount(0);
	});
});

// The map follows a save (docs/dev/05 §5.8); it once held its mount-time snapshot until a reload.
test.describe('when a relationship is entered', () => {
	test.beforeEach(async ({ page }) => {
		await signIn(page);
		await openPerson(page, /Lena Brunner/);
		await enlargeMap(page);
	});

	test('draws the new person into the map, without reloading the page', async ({ page }) => {
		await expect(map(page).locator('canvas').first()).toBeVisible();
		await settled(page);

		// Several cases borrow her as unlinked, so a failure here means one left a link behind.
		expect(
			await stateOf(page, BETTINA),
			`${BETTINA_NAME} should be linked to nobody: another case has left a link behind`
		).toBe('absent');

		// Survives an in-page update and is wiped by a navigation, telling a redraw from a reload.
		await page.evaluate(() => ((window as unknown as { mapStayed: boolean }).mapStayed = true));

		await page.getByRole('button', { name: 'Add relationship' }).click();
		const form = page.locator('form[action="?/addRelationship"]');
		await form.locator('select[name=typeChoice]').selectOption({ label: 'Knows' });
		await pickPerson(form.getByLabel('Person'), BETTINA_NAME);
		await form.getByRole('button', { name: 'Add', exact: true }).click();

		// The list has her…
		await expect(page.getByTestId('relationship-list')).toContainText(BETTINA_NAME);
		// …and so does the map: the renderer's own answer for where that node now is.
		await expect.poll(() => stateOf(page, BETTINA)).toBe('drawn');
		await settled(page);

		expect(
			await page.evaluate(() => (window as unknown as { mapStayed?: boolean }).mapStayed),
			'the map should have redrawn in place, not been rebuilt by a page load'
		).toBe(true);
	});

	test.afterEach(async ({ page }) => {
		// Leaving sends the pending removal, putting the household back.
		await openPerson(page, /Lena Brunner/);
		// Edit mode unfolds the card, so a link listed past the fold is still found.
		await editPeople(page);
		const row = page
			.getByTestId('relationship-list')
			.locator('li')
			.filter({ hasText: BETTINA_NAME });
		if ((await row.count()) === 0) return;
		await row.getByRole('button', { name: `Remove the link to ${BETTINA_NAME}` }).click();
		await expect(page.getByTestId('toast-undo')).toBeVisible();
		await openPerson(page, /Noah Brunner/);

		await openPerson(page, /Lena Brunner/);
		await expect(page.getByTestId('relationship-list')).not.toContainText(BETTINA_NAME);
		await enlargeMap(page);
		await expect(map(page).locator('canvas').first()).toBeVisible();
		await settled(page);
		expect(await stateOf(page, BETTINA)).toBe('absent');
	});
});

// Without JavaScript the server renders the SVG preview and the ~400 KB engine waits behind *Enlarge map* (docs/dev/05 §5.8).
test.describe('without JavaScript', () => {
	test.use({ javaScriptEnabled: false });

	test('still draws the people, and the list links each one', async ({ page }) => {
		await page.goto(`/contacts/${LENA}`);

		const strip = page.getByTestId('person-map-preview').locator('svg.shape-strip');
		await expect(strip).toBeVisible();
		await expect(strip.locator('text', { hasText: /^Markus$/ })).toHaveCount(1);
		await expect(
			page.getByTestId('relationship-list').getByRole('link', { name: 'Markus Brunner' })
		).toHaveAttribute('href', `/contacts/${MARKUS}`);
		// Full screen is a plain link into the graph, and the interactive map never arrives.
		await expect(
			page.getByTestId('person-map-preview').getByRole('link', { name: 'Full screen' })
		).toHaveAttribute('href', `/graph?center=${LENA}`);
		await expect(page.locator('canvas')).toHaveCount(0);
	});
});
