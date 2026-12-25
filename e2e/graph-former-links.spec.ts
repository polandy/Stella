import { expect, test, type Page } from './test';
import { addPerson, editPeople, pickPerson, signIn } from './app';
import { arrangeBy, filterMenu, nodeLabel, settled } from './graph-canvas';
import { LINK, personIdOf, seedHousehold } from './seed';
import { atPhoneLooks, expectFitsWidth } from './width';

// A former link on the map (docs/dev/02 §2.7, docs/dev/05 §5.8); the pair is invented so the demo family is untouched.

const ME = { first: 'Corsin', last: 'Albin' };
const EX = { first: 'Ladina', last: 'Flury' };
const fullName = (who: { first: string; last: string }) => `${who.first} ${who.last}`;

const enteredRow = (page: Page, otherName: string) =>
	page.getByTestId('relationship-list').locator('li').filter({ hasText: otherName });

/** The id of the person whose page is open. */
function contactId(page: Page): string {
	const id = new URL(page.url()).pathname.split('/')[2];
	if (!id) throw new Error(`not on a person's page: ${page.url()}`);
	return id;
}

/** What the renderer holds of the relationship line between two people, as it draws it. */
async function lineBetween(page: Page, a: string, b: string) {
	return page.evaluate(
		([x, y]) => {
			type Edge = {
				data(key: string): string;
				hasClass(name: string): boolean;
				style(name: string): string;
			};
			let el: HTMLElement | null = document.querySelector('canvas');
			while (el && !('_cyreg' in el)) el = el.parentElement;
			const cy = el ? (el as unknown as { _cyreg: { cy: { edges(): Edge[] } } })._cyreg.cy : null;
			const edge = cy
				?.edges()
				.find(
					(e) =>
						e.data('kind') === 'relationship' &&
						((e.data('source') === x && e.data('target') === y) ||
							(e.data('source') === y && e.data('target') === x))
				);
			if (!edge) return null;
			return {
				name: edge.data('label'),
				former: edge.hasClass('former'),
				dashed: edge.style('line-style') === 'dashed',
				highlighted: edge.hasClass('highlight'),
				// A filter keeps the line in the renderer and only stops drawing it.
				drawn: !edge.hasClass('filtered-out') && edge.style('display') !== 'none',
				width: parseFloat(edge.style('width'))
			};
		},
		[a, b]
	);
}

const formerSwitch = (page: Page) => page.getByRole('menuitemcheckbox', { name: /^Former links/ });

test('a former link is drawn dashed and named so, hides behind a remembered switch, and reads "· former" in the tree', async ({
	page
}) => {
	await signIn(page);
	await addPerson(page, EX.first, EX.last);
	const ex = contactId(page);
	await addPerson(page, ME.first, ME.last);
	const me = contactId(page);

	// A partnership, then marked former on its row — the way it ends in real life.
	await page.getByRole('button', { name: 'Add relationship' }).click();
	const form = page.locator('form[action="?/addRelationship"]');
	await form.locator('select[name=typeChoice]').selectOption({ label: 'Partner of' });
	await pickPerson(form.getByLabel('Person'), fullName(EX));
	await form.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(enteredRow(page, fullName(EX))).toBeVisible();
	await editPeople(page);
	await enteredRow(page, fullName(EX)).getByRole('button', { name: 'Edit' }).click();
	const editor = page.locator('form[action="?/editRelationship"]');
	await editor.locator('select[name=status]').selectOption('former');
	await editor.getByRole('button', { name: 'Save' }).click();
	await expect(enteredRow(page, fullName(EX))).toContainText('former');

	// The explorer opens with the centre selected, so the line is lifted and still thinner than a current one.
	await page.goto(`/graph?center=${me}`);
	await expect(page.locator('canvas').first()).toBeVisible();
	await settled(page);
	await expect
		.poll(() => lineBetween(page, me, ex))
		.toMatchObject({
			former: true,
			drawn: true,
			dashed: true,
			highlighted: true
		});
	const line = await lineBetween(page, me, ex);
	expect(line?.name).toMatch(/· former$/);
	expect(line?.width).toBeLessThan(2.6);
	const pill = page.getByRole('button', { name: /^Filter/ });
	await expect(pill).toHaveAccessibleName('Filter: 6 of 6 kinds of line shown');
	await expect(pill).not.toHaveClass(/border-transparent/);

	// Switched off, the line leaves the map and the pill stands out, saying why.
	await filterMenu(page);
	await expect(formerSwitch(page)).toHaveAttribute('aria-checked', 'true');
	await formerSwitch(page).click();
	await expect(formerSwitch(page)).toHaveAttribute('aria-checked', 'false');
	await expect.poll(async () => (await lineBetween(page, me, ex))?.drawn ?? false).toBe(false);
	await page.keyboard.press('Escape');
	await expect(pill).toHaveAccessibleName(
		'Filter: 6 of 6 kinds of line shown, former links hidden'
	);
	await expect(pill).toHaveClass(/border-transparent/);

	// This device remembers the switch.
	await page.reload();
	await expect(page.locator('canvas').first()).toBeVisible();
	await settled(page);
	await expect(pill).toHaveAccessibleName(
		'Filter: 6 of 6 kinds of line shown, former links hidden'
	);
	await expect(pill).toHaveClass(/border-transparent/);
	expect((await lineBetween(page, me, ex))?.drawn ?? false).toBe(false);

	// Back on, and in the family tree the role under her name says the tie has ended.
	await filterMenu(page);
	await formerSwitch(page).click();
	await expect(formerSwitch(page)).toHaveAttribute('aria-checked', 'true');
	await page.keyboard.press('Escape');
	await expect.poll(async () => (await lineBetween(page, me, ex))?.drawn).toBe(true);
	await arrangeBy(page, 'Tree');
	await settled(page);
	await expect.poll(() => nodeLabel(page, ex)).toMatch(/^Ladina.*\n.+ · former$/);
});

test('a widowed partnership stays solid, survives the switch, and reads "· widowed" with a †', async ({
	page
}) => {
	const [survivor, late, gone] = ['Seraina Cadonau', 'Gion Cadonau', 'Luzi Tschuor'];
	await signIn(page);
	await seedHousehold(
		page,
		[survivor, late, gone],
		[
			{ from: survivor, to: late, type: LINK.spouseOf },
			{ from: survivor, to: gone, type: LINK.partnerOf, status: 'former' }
		],
		{ [late]: 'male' },
		[],
		[],
		[late]
	);
	const [me, lateId, goneId] = [survivor, late, gone].map(personIdOf);

	await page.goto(`/graph?center=${me}`);
	await expect(page.locator('canvas').first()).toBeVisible();
	await settled(page);
	await expect
		.poll(() => lineBetween(page, me, lateId))
		.toMatchObject({ former: false, dashed: false, drawn: true });
	expect((await lineBetween(page, me, lateId))?.name).toBe('Spouse of · widowed');
	await expect.poll(() => nodeLabel(page, lateId)).toMatch(/^Gion\sCadonau\u00a0†$/);

	await filterMenu(page);
	await formerSwitch(page).click();
	await page.keyboard.press('Escape');
	await expect.poll(async () => (await lineBetween(page, me, goneId))?.drawn ?? false).toBe(false);
	expect((await lineBetween(page, me, lateId))?.drawn).toBe(true);

	await arrangeBy(page, 'Tree');
	await settled(page);
	await expect.poll(() => nodeLabel(page, lateId)).toMatch(/†\nHusband · widowed$/);

	// The preview on the survivor's page writes the dagger too, and nothing scrolls sideways.
	await page.goto(`/contacts/${me}`);
	await expect(page.getByTestId('person-map-preview').locator('text.who:visible')).toContainText([
		'Gion\u00a0†'
	]);
	await atPhoneLooks(page, async () => {
		await expect(page.getByTestId('person-map-preview')).toBeVisible();
		await expectFitsWidth(page);
	});
	for (const size of [
		{ width: 360, height: 800 },
		{ width: 390, height: 844 },
		{ width: 1194, height: 834 }
	]) {
		await page.setViewportSize(size);
		await page.goto(`/contacts/${me}`);
		await expect(page.getByTestId('person-map-preview')).toBeVisible();
		await expectFitsWidth(page);
		await page.goto(`/graph?center=${me}&full=1`);
		await expect(page.locator('canvas').first()).toBeVisible();
		await settled(page);
		await expectFitsWidth(page);
	}
});

test('a late partner is "(deceased)" to the keyboard only, and carries a † in the peek panel', async ({
	page
}) => {
	const [survivor, late] = ['Ladina Caduff', 'Curdin Caduff'];
	await signIn(page);
	await seedHousehold(
		page,
		[survivor, late],
		[{ from: survivor, to: late, type: LINK.spouseOf }],
		{},
		[],
		[],
		[late]
	);
	const [me, lateId] = [survivor, late].map(personIdOf);

	// The path chain is read on screen, so it carries the plain name.
	await page.goto(`/graph?center=${me}&path=${lateId}`);
	await expect(page.getByTestId('path-prompt')).toHaveText(`${survivor} → ${late}`);

	// Centred and selected, the late partner is where the keyboard arrives.
	await page.goto(`/graph?center=${lateId}`);
	await expect(page.locator('canvas').first()).toBeVisible();
	await settled(page);
	const canvas = page.getByRole('application', { name: 'Relationship map' });
	await page.getByLabel('Find a person', { exact: true }).focus();
	await page.keyboard.press('Shift+Tab');
	await expect(canvas).toBeFocused();
	await expect(page.locator('[role="application"] ~ p[aria-live="polite"]')).toHaveText(
		`${late} (deceased), selected`
	);
	const peek = page
		.getByRole('complementary')
		.filter({ has: page.getByRole('link', { name: 'Open profile' }) });
	await expect(peek).toContainText(`${late}\u00a0†`);
});
