import { expect, test, type Page } from './test';
import { signIn } from './app';
import {
	arrangeBy,
	arrangement,
	bowedLines,
	routedLines,
	circlesOnCanvas,
	clickNode,
	filterMenu,
	highlightedLabels,
	kinshipLineId,
	lineStateOf,
	linesShownBetween,
	namesNotDrawn,
	nodeLabel,
	overlappingNodes,
	routedLineNames,
	settled,
	stateOf
} from './graph-canvas';

// The explorer's toolbar and peek panel (docs/dev/05 §5.8); what the canvas draws is held by `theme.test.ts` and `elements.test.ts`.

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('the Filter menu is the legend, and the pill counts what is shown', async ({ page }) => {
	await page.goto('/graph?center=demo-c-hans');
	await expect(page.locator('canvas').first()).toBeVisible();
	await expect(
		page.getByRole('button', { name: 'Filter: 6 of 6 kinds of line shown' })
	).toBeVisible();

	const menu = await filterMenu(page);
	for (const label of ['Family', 'Romantic', 'Social', 'Work', 'Circles', 'Kinship']) {
		await expect(menu.getByRole('menuitemcheckbox', { name: label, exact: true })).toHaveAttribute(
			'aria-checked',
			'true'
		);
	}
	await expect(page.getByText('Connections', { exact: true })).toHaveCount(0);

	// A toggle leaves the menu open for the next one, and the pill says what was left out.
	await menu.getByRole('menuitemcheckbox', { name: 'Family', exact: true }).click();
	await expect(menu.getByRole('menuitemcheckbox', { name: 'Family', exact: true })).toHaveAttribute(
		'aria-checked',
		'false'
	);
	await expect(
		page.getByRole('button', { name: 'Filter: 5 of 6 kinds of line shown' })
	).toBeVisible();

	// Escape closes it and hands focus back to the pill.
	await page.keyboard.press('Escape');
	await expect(menu).toHaveCount(0);
	await expect(page.getByRole('button', { name: /^Filter/ })).toBeFocused();
});

test('opens the peek panel on the centred person with their face, name and a way to their page', async ({
	page
}) => {
	await page.goto('/graph?center=demo-c-hans');
	await expect(page.locator('canvas').first()).toBeVisible();

	// The explorer opens with the centred person selected, so the panel is his from the start.
	const peek = page.getByRole('complementary');
	await expect(peek.getByText('Hans Brunner')).toBeVisible();
	await expect(peek.getByText('HB')).toBeVisible();
	await expect(peek.getByRole('button', { name: 'Close' })).toBeVisible();

	await peek.getByRole('link', { name: 'Open profile' }).click();
	await expect(page).toHaveURL(/\/contacts\/demo-c-hans$/);
});

test('expanding a person brings the connections of theirs the canvas did not have', async ({
	page
}) => {
	// Peter is no relative of Hans; this also proves the re-layout guard lets a growing graph settle.
	await page.goto('/graph?center=demo-c-hans');
	await expect(page.locator('canvas').first()).toBeVisible();
	await settled(page);
	expect(await stateOf(page, 'demo-c-peter')).toBe('absent');

	// Through the search field: a node under the peek panel cannot be clicked, and where the layout puts her is not this case's business.
	await page.getByLabel('Find a person', { exact: true }).fill('Sandra');
	await page
		.getByTestId('graph-suggestions')
		.getByRole('button', { name: 'Sandra Brunner-Keller' })
		.click();
	const peek = page.getByRole('complementary');
	await expect(peek.getByText('Sandra Brunner-Keller')).toBeVisible();
	await peek.getByRole('button', { name: 'Expand connections' }).click();

	await expect(async () => expect(await stateOf(page, 'demo-c-peter')).toBe('drawn')).toPass();
	await settled(page);
});

test('in Free, expanding moves nobody already on the map, and arranging it freely re-arranges it', async ({
	page
}) => {
	await page.goto('/graph?center=demo-c-hans');
	await expect(page.locator('canvas').first()).toBeVisible();
	await settled(page);
	const before = await arrangement(page);
	expect(before.has('demo-c-peter')).toBe(false);

	await page.getByLabel('Find a person', { exact: true }).fill('Sandra');
	await page
		.getByTestId('graph-suggestions')
		.getByRole('button', { name: 'Sandra Brunner-Keller' })
		.click();
	const peek = page.getByRole('complementary');
	await expect(peek.getByText('Sandra Brunner-Keller')).toBeVisible();
	await peek.getByRole('button', { name: 'Expand connections' }).click();
	await expect(async () => expect(await stateOf(page, 'demo-c-peter')).toBe('drawn')).toPass();
	await settled(page);

	// Peter came in and everyone else stands where they stood (the map opens in Free; the Tree lays out again on expand, docs/dev/05 §5.8).
	const grown = await arrangement(page);
	expect(grown.has('demo-c-peter')).toBe(true);
	for (const [id, point] of before) expect(grown.get(id), id).toEqual(point);

	// Arranging is the one thing that may move them: the map is arranged afresh.
	await arrangeBy(page, 'Free');
	await settled(page);
	const tidied = await arrangement(page);
	const moved = [...grown].filter(([id, p]) => {
		const q = tidied.get(id);
		return !q || q.x !== p.x || q.y !== p.y;
	});
	expect(moved.length).toBeGreaterThan(0);
});

test('draws the same map on every visit', async ({ page }) => {
	// Rounded to the pixel: the same people in the same places, not the same floating point.
	const visit = async () => {
		await page.goto('/graph?center=demo-c-lena');
		await settled(page);
		return [...(await arrangement(page))]
			.map(([id, at]) => `${id} ${Math.round(at.x)},${Math.round(at.y)}`)
			.sort();
	};

	const first = await visit();
	// A map of several people: one person alone would be the same map by default.
	expect(first.length).toBeGreaterThan(5);
	expect(await visit()).toEqual(first);
	expect(await visit()).toEqual(first);
});

test('Tree sets each generation on a row of its own and draws the family lines at right angles', async ({
	page
}) => {
	await page.goto('/graph?center=demo-c-hans');
	await expect(page.locator('canvas').first()).toBeVisible();
	await settled(page);

	await arrangeBy(page, 'Tree');
	await settled(page);
	await expect(page.getByRole('button', { name: 'Arrange: Tree' })).toBeVisible();

	// Hans and his wife on one row, their son below them, their granddaughter below him.
	const at = await arrangement(page);
	const row = (id: string) => at.get(`demo-c-${id}`)!.y;
	expect(row('rosa')).toBe(row('hans'));
	expect(row('markus')).toBeGreaterThan(row('hans'));
	expect(row('lena')).toBeGreaterThan(row('markus'));
	expect(await overlappingNodes(page)).toEqual([]);
	// Parent lines drop to a bar over the children; the grandparent lines go round the row between.
	expect(await routedLines(page)).toBeGreaterThan(0);

	// Free draws every line straight again.
	await arrangeBy(page, 'Free');
	await settled(page);
	expect(await bowedLines(page)).toBe(0);
	expect(await routedLines(page)).toBe(0);
});

// The family tree around a person (docs/dev/05 §5.8): roles under the names, an "Outside the family" shelf, and an expand that lays the tree out again.

const LENA = 'demo-c-lena';
const SANDRA = 'demo-c-sandra';
/** Sandra's friend and nobody else's: she reaches the map only by expanding Sandra. */
const NICOLE = 'demo-c-nicole';

/** Lena's map, arranged as her family tree. */
async function lenasTree(page: Page) {
	await page.goto(`/graph?center=${LENA}`);
	await expect(page.locator('canvas').first()).toBeVisible();
	await settled(page);
	await arrangeBy(page, 'Tree');
	await settled(page);
}

test('the tree writes each relative’s role under their name, and its lines are named only on the Labels switch', async ({
	page
}) => {
	await lenasTree(page);

	await expect.poll(() => nodeLabel(page, 'demo-c-markus')).toMatch(/^Markus.*\nFather$/);
	await expect.poll(() => nodeLabel(page, 'demo-c-rosa')).toMatch(/\nGrandmother$/);
	// Right-angled lines, none of them named: the roles say it.
	const quiet = await routedLineNames(page);
	expect(quiet.routed).toBeGreaterThan(0);
	expect(quiet.named).toBe(0);

	const menu = await filterMenu(page);
	const labels = menu.getByRole('menuitemcheckbox', { name: /^Labels/ });
	await expect(labels).toHaveAttribute('aria-checked', 'false');
	await labels.click();
	await expect(labels).toHaveAttribute('aria-checked', 'true');
	await expect.poll(async () => (await routedLineNames(page)).named).toBeGreaterThan(0);

	await labels.click();
	await expect(labels).toHaveAttribute('aria-checked', 'false');
	await expect.poll(() => routedLineNames(page)).toMatchObject({ named: 0 });
	expect((await routedLineNames(page)).routed).toBeGreaterThan(0);
});

test('a circle on the tree’s shelf names its people on the map', async ({ page }) => {
	await lenasTree(page);

	await expect.poll(() => nodeLabel(page, 'caption:outside-family')).toBe('Outside the family');
	await expect
		.poll(() => nodeLabel(page, 'demo-circle-turnverein'))
		.toMatch(/^Turnverein Länggasse\n.*Lena/);
});

test('expanding in the tree lays it out again, every name still drawn, the expanded person’s friends unlinked until she is tapped', async ({
	page
}) => {
	await lenasTree(page);
	expect(await stateOf(page, NICOLE)).toBe('absent');

	await page.getByLabel('Find a person', { exact: true }).fill('Sandra');
	await page
		.getByTestId('graph-suggestions')
		.getByRole('button', { name: 'Sandra Brunner-Keller' })
		.click();
	const peek = page.getByRole('complementary');
	await expect(peek.getByText('Sandra Brunner-Keller')).toBeVisible();
	await peek.getByRole('button', { name: 'Expand connections' }).click();
	await expect.poll(() => stateOf(page, NICOLE)).toBe('drawn');
	await settled(page);

	// Still a tree, the newcomer on the shelf saying whose friend she is.
	expect(await routedLines(page)).toBeGreaterThan(0);
	await expect.poll(() => nodeLabel(page, NICOLE)).toMatch(/\nFriend of Sandra/);
	// No name went missing in the framing that shows the bigger tree.
	const names = await namesNotDrawn(page);
	expect(names.named).toBeGreaterThan(20);
	expect(names.undrawn).toEqual([]);

	// Sandra was expanded, not asked about: her partner bar is drawn, her friendship is not.
	expect(await linesShownBetween(page, SANDRA, 'demo-c-markus')).toBeGreaterThan(0);
	expect(await linesShownBetween(page, SANDRA, NICOLE)).toBe(0);

	await peek.getByRole('button', { name: 'Close' }).click();
	await expect(peek.getByText('Sandra Brunner-Keller')).toHaveCount(0);
	await settled(page);
	await clickNode(page, SANDRA);
	await expect(peek.getByText('Sandra Brunner-Keller')).toBeVisible();
	await expect.poll(() => linesShownBetween(page, SANDRA, NICOLE)).toBe(1);
});

test('By circle stands Lena with one of her circles, the circles apart and nobody on top of anybody', async ({
	page
}) => {
	await page.goto('/graph?center=demo-c-lena');
	await expect(page.locator('canvas').first()).toBeVisible();
	await settled(page);

	await arrangeBy(page, 'By circle');
	await settled(page);
	await expect(page.getByRole('button', { name: 'Arrange: By circle' })).toBeVisible();

	const circles = await circlesOnCanvas(page);
	expect(circles.length, 'Lena is in three circles').toBeGreaterThanOrEqual(2);
	const at = await arrangement(page);
	const apart = (a: string, b: string) =>
		Math.hypot(at.get(a)!.x - at.get(b)!.x, at.get(a)!.y - at.get(b)!.y);
	const [home, ...others] = [...circles].sort(
		(a, b) => apart(a, 'demo-c-lena') - apart(b, 'demo-c-lena')
	);
	// She stands on one ring, and every other circle keeps its distance from that group.
	for (const other of others) {
		expect(apart(home, other)).toBeGreaterThan(2 * apart(home, 'demo-c-lena'));
	}
	expect(await overlappingNodes(page)).toEqual([]);
});

test('draws the relatives nobody entered, and the Kinship filter takes them away', async ({
	page
}) => {
	// Timo is tied to Lena by nothing stored; the cousin line is worked out through shared grandparents.
	await page.goto('/graph?center=demo-c-lena');
	await expect(page.locator('canvas').first()).toBeVisible();
	await expect(async () => expect(await stateOf(page, 'demo-c-timo')).toBe('drawn')).toPass();

	const kinship = (await filterMenu(page)).getByRole('menuitemcheckbox', {
		name: 'Kinship',
		exact: true
	});
	await kinship.click();
	await expect(kinship).toHaveAttribute('aria-checked', 'false');
	await expect(async () =>
		expect(await stateOf(page, 'demo-c-timo')).toBe('filtered-out')
	).toPass();
	// Her father stays: he is there through an entered relationship, not a derived one.
	expect(await stateOf(page, 'demo-c-markus')).toBe('drawn');

	await kinship.click();
	await expect(async () => expect(await stateOf(page, 'demo-c-timo')).toBe('drawn')).toPass();
});

/** Brings a person up through the search field, which selects them and opens their panel. */
async function findPerson(page: Page, name: string) {
	await page.getByLabel('Find a person', { exact: true }).fill(name);
	await page.getByTestId('graph-suggestions').getByRole('button', { name }).click();
	await expect(page.getByRole('complementary').getByText(name)).toBeVisible();
}

test('leaves a derived line off while the links it abbreviates are on the map', async ({
	page
}) => {
	// Markus and Daniel are brothers: Lena is Daniel's niece and Timo Markus's nephew (docs/dev/02 §2.7).
	const niece = kinshipLineId('demo-c-daniel', 'demo-c-lena');
	const nephew = kinshipLineId('demo-c-markus', 'demo-c-timo');
	await page.goto('/graph?center=demo-c-daniel');
	await expect(page.locator('canvas').first()).toBeVisible();
	await settled(page);

	// Markus not opened yet, so the niece line alone joins Lena to Daniel and stays as the bridge.
	await page.getByRole('complementary').getByRole('button', { name: 'Close' }).click();
	await expect(async () => expect(await highlightedLabels(page)).toEqual([])).toPass();
	expect(await lineStateOf(page, niece)).toBe('drawn');

	// Opening Markus up draws the chain Daniel – Markus – Lena, and the shorthand goes.
	await findPerson(page, 'Markus Brunner');
	await page.getByRole('complementary').getByRole('button', { name: 'Expand connections' }).click();
	// Corinne is nobody's relative on Daniel's side, so her arrival says the expansion has landed.
	await expect(async () => expect(await stateOf(page, 'demo-c-corinne')).toBe('drawn')).toPass();
	await expect(async () => expect(await lineStateOf(page, niece)).toBe('filtered-out')).toPass();
	// Lena herself stays: she is on the map through her father now.
	expect(await stateOf(page, 'demo-c-lena')).toBe('drawn');

	// Selecting Daniel names every line around him, the niece among them.
	await findPerson(page, 'Daniel Brunner');
	await expect(async () => expect(await lineStateOf(page, niece)).toBe('drawn')).toPass();
	// One line per pair, named from whichever end the engine asked first.
	expect(await highlightedLabels(page)).toEqual(
		expect.arrayContaining([expect.stringMatching(/^(Niece|Uncle)$/)])
	);
	// Markus's own nephew line came with him, and its chain runs through Daniel, already here.
	expect(await lineStateOf(page, nephew)).toBe('filtered-out');

	// Unselected again, it goes — until the reader asks for every derived line.
	await page.getByRole('complementary').getByRole('button', { name: 'Close' }).click();
	await expect(async () => expect(await lineStateOf(page, niece)).toBe('filtered-out')).toPass();
	const menu = await filterMenu(page);
	await expect(menu.getByRole('menuitemcheckbox', { name: /^Labels/ })).toHaveAttribute(
		'aria-checked',
		'true'
	);
	const all = menu.getByRole('menuitemcheckbox', { name: /^All kinship lines/ });
	await all.click();
	await expect(all).toHaveAttribute('aria-checked', 'true');
	await expect(async () => expect(await lineStateOf(page, niece)).toBe('drawn')).toPass();
	expect(await lineStateOf(page, nephew)).toBe('drawn');

	// The switch belongs to the Kinship chip: with the chip off it has nothing to show.
	await menu.getByRole('menuitemcheckbox', { name: 'Kinship', exact: true }).click();
	await expect(all).toHaveCount(0);
	await expect(async () => expect(await lineStateOf(page, niece)).toBe('filtered-out')).toPass();
});

test('remembers the Labels and All kinship lines switches on this device', async ({ page }) => {
	await page.goto('/graph?center=demo-c-daniel');
	await expect(page.locator('canvas').first()).toBeVisible();
	let menu = await filterMenu(page);
	const labels = () => menu.getByRole('menuitemcheckbox', { name: /^Labels/ });
	const all = () => menu.getByRole('menuitemcheckbox', { name: /^All kinship lines/ });
	// Both start the way a first visit shows them: names on, the repeating lines off.
	await expect(labels()).toHaveAttribute('aria-checked', 'true');
	await expect(all()).toHaveAttribute('aria-checked', 'false');
	await labels().click();
	await all().click();
	await expect(labels()).toHaveAttribute('aria-checked', 'false');
	await expect(all()).toHaveAttribute('aria-checked', 'true');

	await page.reload();
	await settled(page);

	menu = await filterMenu(page);
	await expect(labels()).toHaveAttribute('aria-checked', 'false');
	await expect(all()).toHaveAttribute('aria-checked', 'true');
});

test('a connection path answers with the people in between, not with the derived shortcut', async ({
	page
}) => {
	await page.goto('/graph?center=demo-c-lena');
	await expect(page.locator('canvas').first()).toBeVisible();
	await expect(async () => expect(await stateOf(page, 'demo-c-timo')).toBe('drawn')).toPass();
	// Nodes must stop travelling first: a click mid-flight lands on the background and clears the pick.
	await settled(page);

	// Reachable with the peek panel open — the toolbar keeps clear of it.
	await page.getByRole('button', { name: 'Connection path' }).click();
	const prompt = page.getByTestId('path-prompt');
	await expect(prompt).toHaveText('Pick two people to trace how they’re connected.');

	await clickNode(page, 'demo-c-lena');
	await expect(prompt).toHaveText('Now pick the second person…');
	await clickNode(page, 'demo-c-timo');
	await expect(prompt).toContainText('→');

	// The cousin line would make this a single hop; the answer names the grandfather instead.
	await expect(prompt).toHaveText('Lena Brunner → Hans Brunner → Timo Brunner');
});

test('names the lines around the selected person, and only while they are selected', async ({
	page
}) => {
	// The explorer opens with the centred person selected, so her lines carry their names at once.
	await page.goto('/graph?center=demo-c-lena');
	await expect(page.locator('canvas').first()).toBeVisible();

	await expect(async () => expect(await highlightedLabels(page)).toContain('Cousin')).toPass();
	const labels = await highlightedLabels(page);
	expect(labels).toContain('Cousin'); // worked out
	expect(labels).toContain('Parent of'); // entered

	await page.getByRole('complementary').getByRole('button', { name: 'Close' }).click();
	await expect(async () => expect(await highlightedLabels(page)).toEqual([])).toPass();
});

// The toolbar's search (docs/dev/05 §5.8): on a narrow window the names were painted behind the wrapped chips, so what is on top is read.

/** The owner of the topmost element at each page point — a positive reading, never a nothing. */
async function ownersAt(page: Page, points: { x: number; y: number }[]): Promise<string[]> {
	return page.evaluate(
		(pts) =>
			pts.map(({ x, y }) => {
				const el = document.elementFromPoint(x, y);
				if (!el) return 'nothing';
				if (el.closest('[data-testid="graph-suggestions"]')) return 'suggestions';
				const button = el.closest('button');
				return button ? `chip: ${button.textContent?.trim()}` : el.tagName.toLowerCase();
			}),
		points
	);
}

test('keeps the phone toolbar to the search field’s row, clear of the suggested names', async ({
	page
}) => {
	await page.setViewportSize({ width: 320, height: 800 });
	await page.goto('/graph?center=demo-c-hans&full=1');
	await expect(page.locator('canvas').first()).toBeVisible();

	const field = page.getByLabel('Find a person', { exact: true });
	await field.fill('bru');
	const list = page.getByTestId('graph-suggestions');
	await expect(list.getByRole('button', { name: 'Hans Brunner' })).toBeVisible();

	// On a phone every tool is an icon beside the field (docs/dev/05 §5.8), even at 320 pixels.
	const fieldBox = await field.boundingBox();
	const chipBox = await page.getByRole('button', { name: 'Connection path' }).boundingBox();
	const listBox = await list.boundingBox();
	if (!fieldBox || !chipBox || !listBox) throw new Error('the toolbar has no layout');
	expect(chipBox.y).toBeLessThan(fieldBox.y + fieldBox.height);
	expect(chipBox.y + chipBox.height).toBeLessThanOrEqual(listBox.y);

	// Every name answers for its own position.
	const rows = await list.getByRole('button').all();
	const points = await Promise.all(
		rows.map(async (row) => {
			const box = await row.boundingBox();
			if (!box) throw new Error('a suggested name has no layout');
			return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
		})
	);
	expect(points.length).toBeGreaterThan(0);
	expect(await ownersAt(page, points)).toEqual(points.map(() => 'suggestions'));

	// And the name takes the click, rather than a chip swallowing it.
	await list.getByRole('button', { name: 'Hans Brunner' }).click();
	await expect(page.getByRole('complementary').getByText('Hans Brunner')).toBeVisible();
});

// The explorer's phone layout (docs/dev/05 §5.8, screens/graph.md) at the Pixel 9 Pro's width.

test('on a phone the peek panel is a one-row strip with short-worded actions', async ({ page }) => {
	await page.setViewportSize({ width: 412, height: 915 });
	await page.goto('/graph?center=demo-c-hans&full=1');
	await expect(page.locator('canvas').first()).toBeVisible();

	// Sandra still has connections to bring, so the strip offers Expand as well as Profile.
	await page.getByLabel('Find a person', { exact: true }).fill('Sandra');
	await page
		.getByTestId('graph-suggestions')
		.getByRole('button', { name: 'Sandra Brunner-Keller' })
		.click();
	const peek = page.getByRole('complementary');
	const name = peek.getByText('Sandra Brunner-Keller', { exact: true });
	// The full words stay the accessible names; the strip shows a word each.
	const expand = peek.getByRole('button', { name: 'Expand connections' });
	const profile = peek.getByRole('link', { name: 'Open profile' });
	const close = peek.getByRole('button', { name: 'Close' });
	// innerText, not textContent: the full words are still in the button, hidden on a phone.
	await expect(expand).toBeVisible();
	expect((await expand.innerText()).trim()).toBe('Expand');
	expect((await profile.innerText()).trim()).toBe('Profile');

	// Name, both actions and Close share one row: each centre lies within the name's height.
	const nameBox = await name.boundingBox();
	if (!nameBox) throw new Error('the strip has no layout');
	for (const control of [expand, profile, close]) {
		const box = await control.boundingBox();
		if (!box) throw new Error('a strip control has no layout');
		const middle = box.y + box.height / 2;
		expect(middle).toBeGreaterThan(nameBox.y);
		expect(middle).toBeLessThan(nameBox.y + nameBox.height);
	}

	await profile.click();
	await expect(page).toHaveURL(/\/contacts\/demo-c-sandra/);
});

test('on a phone a narrowed filter shows a dot on its icon', async ({ page }) => {
	await page.setViewportSize({ width: 412, height: 915 });
	await page.goto('/graph?center=demo-c-hans&full=1');
	await expect(page.locator('canvas').first()).toBeVisible();
	const dot = page.getByTestId('menu-narrowed-dot');
	await expect(dot).toHaveCount(0);

	const menu = await filterMenu(page);
	await menu.getByRole('menuitemcheckbox', { name: 'Family', exact: true }).click();
	await page.keyboard.press('Escape');
	await expect(dot).toBeVisible();
});

test('on a phone the bar above the map carries the views and the way back', async ({ page }) => {
	await page.setViewportSize({ width: 412, height: 915 });
	const bar = page.getByTestId('graph-hint-bar');

	await page.goto('/graph?center=demo-c-hans&full=1');
	await expect(page.locator('canvas').first()).toBeVisible();
	await expect(bar.getByRole('link', { name: /Hans Brunner/ })).toBeVisible();

	// Opened without a centre the reader has nowhere to go back to; the views stay.
	await page.goto('/graph');
	await expect(page.getByRole('group', { name: /^Family tree around / })).toBeVisible();
	await expect(bar.getByRole('tab', { name: 'Family map' })).toBeVisible();
	await expect(bar.getByRole('link')).toHaveCount(0);
});
