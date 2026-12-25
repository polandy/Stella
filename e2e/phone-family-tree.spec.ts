import { expect, test, type Page } from './test';
import { addPerson, factEditor, pickPerson, releaseSelfClaim, signIn } from './app';
import { atPhoneLooks, expectFitsWidth } from './width';
import { LINK, personIdOf, seedHousehold } from './seed';
import { readFileSync } from 'node:fs';

// The phone's family tree on /graph (docs/dev/design/screens/graph.md), with Markus said to be the member's own person.

const PICTURE = readFileSync('e2e/fixtures/monica-photos/photos/ottilie-avatar.png');
const ME = 'Markus Brunner';
const ME_ID = 'demo-c-markus';

async function sayIAm(page: Page, name: string): Promise<void> {
	await page.goto('/settings');
	await pickPerson(page.getByLabel('Which of these people is you'), name);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByText('Saved.')).toBeVisible();
}

const tree = (page: Page) => page.getByRole('group', { name: /^Family tree around / });
const node = (page: Page, name: RegExp) => tree(page).getByRole('link', { name });
const outside = (page: Page) => page.getByTestId('phone-tree-outside');
const explorer = (page: Page) => page.locator('#people-view-panel canvas').first();

test.describe('on a phone', () => {
	test.use({ viewport: { width: 412, height: 915 }, hasTouch: true });

	test.beforeEach(async ({ page }) => {
		await signIn(page);
		await sayIAm(page, ME);
		await page.goto('/graph');
	});

	test.afterEach(async ({ page }) => {
		await releaseSelfClaim(page);
	});

	test('shows the member’s own person in the middle and a parent above', async ({ page }) => {
		await expect(page.getByRole('heading', { name: 'Around you' })).toBeVisible();
		await expect(tree(page)).toBeVisible();
		const me = await node(page, /^Markus Brunner$/)
			.locator('circle')
			.first()
			.boundingBox();
		const parent = await node(page, /^Hans .*, Father$/)
			.locator('circle')
			.first()
			.boundingBox();
		const box = await tree(page).boundingBox();
		if (!me || !parent || !box) throw new Error('the tree has no layout');
		expect(parent.y + parent.height).toBeLessThan(me.y);
		expect(me.x).toBeGreaterThan(box.x);
		expect(me.x + me.width).toBeLessThan(box.x + box.width);
		await expect(explorer(page)).toHaveCount(0);
	});

	test('draws parent lines solid and partner lines dashed', async ({ page }) => {
		await expect(tree(page)).toBeVisible();
		await expect(tree(page).locator('path:not([stroke-dasharray])').first()).toBeAttached();
		await expect(tree(page).locator('path[stroke-dasharray]').first()).toBeAttached();
		await expect(page.getByText('Solid lines join parents and children')).toBeVisible();
	});

	test('offers to add a relationship where no family is on record', async ({ page }) => {
		await page.goto('/graph?center=demo-c-vreni');
		await expect(page.getByText(/^No family is on record for Vreni.* yet\.$/)).toBeVisible();
		await expect(page.getByText('Solid lines join')).toHaveCount(0);
		await expect(page.getByRole('link', { name: 'Add a relationship' })).toHaveAttribute(
			'href',
			'/contacts/demo-c-vreni#section-relationships'
		);
	});

	test('keeps the explorer for a path and for a circle as centre', async ({ page }) => {
		for (const address of [
			`/graph?center=${ME_ID}&path=demo-c-sandra`,
			'/graph?center=demo-circle-turnverein'
		]) {
			await page.goto(address);
			await expect(explorer(page)).toBeVisible();
			await expect(tree(page)).toHaveCount(0);
		}
	});

	test('a name in the tree is at least 12 px high', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 640 });
		const name = node(page, /^Markus Brunner$/).locator('text.who');
		await expect(name).toBeVisible();
		expect((await name.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(12);
		const tap = await node(page, /^Markus Brunner$/).boundingBox();
		expect(tap?.width ?? 0).toBeGreaterThanOrEqual(44);
		expect(tap?.height ?? 0).toBeGreaterThanOrEqual(44);
	});

	test('tapping a person opens their page', async ({ page }) => {
		await node(page, /^Hans .*, Father$/).tap();
		await expect(page).toHaveURL(/\/contacts\/demo-c-hans$/);
		await expect(page.getByRole('heading', { name: /^Hans / })).toBeVisible();
	});

	test('lists a friend outside the family with the role', async ({ page }) => {
		await expect(outside(page).getByRole('heading')).toContainText('Outside the family');
		const friend = outside(page).getByRole('link', { name: /Thomas/ });
		await expect(friend).toContainText('Friend');
		expect((await friend.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
	});

	test('opens the full map and leads back', async ({ page }) => {
		await page.getByRole('link', { name: 'Open the full map' }).tap();
		await expect(page).toHaveURL(new RegExp(`/graph\\?center=${ME_ID}&full=1$`));
		await expect(explorer(page)).toBeVisible();
		await expect(tree(page)).toHaveCount(0);
		await page.getByRole('link', { name: 'Family tree', exact: true }).tap();
		await expect(tree(page)).toBeVisible();
	});

	test('changes the centre through the picker', async ({ page }) => {
		await page.getByRole('button', { name: 'Centre: Markus' }).tap();
		await pickPerson(
			page.getByRole('combobox', { name: 'Find a person' }),
			'Sandra Brunner-Keller'
		);
		await expect(page).toHaveURL(/\/graph\?center=demo-c-sandra$/);
		await expect(page.getByRole('heading', { name: 'Around Sandra' })).toBeVisible();
		await expect(node(page, /^Sandra Brunner-Keller$/)).toBeVisible();
	});

	test('fits both phone widths in light and dark', async ({ page }) => {
		await atPhoneLooks(page, async () => {
			await expect(tree(page)).toBeVisible();
			await expect(page.getByRole('link', { name: 'Open the full map' })).toBeVisible();
			await expectFitsWidth(page);
		});
	});

	test('writes a late husband as widowed, with a dagger and a current line', async ({ page }) => {
		const [survivor, late] = ['Ursina Demont', 'Flurin Demont'];
		await seedHousehold(
			page,
			[survivor, late],
			[{ from: survivor, to: late, type: LINK.spouseOf }],
			{ [late]: 'male' },
			[],
			[],
			[late]
		);
		await page.goto(`/graph?center=${personIdOf(survivor)}`);

		const husband = node(page, /^Flurin Demont \(deceased\), Husband · widowed$/);
		await expect(husband.locator('text.who')).toHaveText('Flurin\u00a0†');
		await expect(husband.locator('text.role')).toHaveText(['Husband', '· widowed']);
		await expect(tree(page).locator('path[stroke-dasharray]')).toHaveAttribute('opacity', '1');
		await atPhoneLooks(page, async () => {
			await expect(husband).toBeVisible();
			await expectFitsWidth(page);
		});
	});

	test('lists a late friend outside the family with a dagger, spoken as a word', async ({
		page
	}) => {
		const [survivor, child, late] = ['Martina Salis', 'Nico Salis', 'Armon Bisaz'];
		await seedHousehold(
			page,
			[survivor, child, late],
			[
				{ from: survivor, to: child, type: LINK.parentOf },
				{ from: survivor, to: late, type: LINK.friendOf }
			],
			{},
			[],
			[],
			[late]
		);
		await page.goto(`/graph?center=${personIdOf(survivor)}`);

		const friend = outside(page).getByRole('link', { name: /Armon Bisaz \(deceased\)/ });
		await expect(friend.locator('span[aria-hidden="true"]').last()).toHaveText(`${late}\u00a0†`);
		await atPhoneLooks(page, async () => {
			await expect(friend).toBeVisible();
			await expectFitsWidth(page);
		});
	});

	test('rings the centre alone in the primary token', async ({ page }) => {
		const ring = 'circle[stroke="var(--primary)"]';
		await expect(node(page, /^Markus Brunner$/).locator(ring)).toBeVisible();
		await expect(tree(page).locator(ring)).toHaveCount(1);
	});

	test('rings a focused person around the name and both role lines', async ({ page }) => {
		// Keyboard focus, so :focus-visible applies.
		const inLaw = node(page, /, Father-in-law$/).first();
		await page.keyboard.press('Shift');
		await inLaw.focus();
		const ring = inLaw.locator('rect.focus');
		await expect(ring).not.toHaveCSS('stroke', 'none');
		const frame = await ring.boundingBox();
		if (!frame) throw new Error('the ring has no layout');
		await expect(inLaw.locator('text.role')).toHaveCount(2);
		for (const part of await inLaw.locator('circle, text.who, text.role').all()) {
			const box = await part.boundingBox();
			if (!box) throw new Error('a part of the person has no layout');
			expect(box.y).toBeGreaterThanOrEqual(frame.y);
			expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height);
		}
	});

	test('shows initials, then the photo, fades a death and leaves out an empty list', async ({
		page
	}) => {
		const first = `Ida${Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
			String.fromCharCode(97 + (byte % 26))
		).join('')}`;
		await addPerson(page, first, 'Stammbaum');
		const profile = page.url();
		const id = new URL(profile).pathname.split('/').at(-1);
		const person = node(page, new RegExp(`^${first} Stammbaum$`));

		await page.goto(`/graph?center=${id}`);
		await expect(person.locator('text.initial')).toHaveText('IS');
		await expect(person.locator('image')).toHaveCount(0);
		await expect(person.locator('g')).toHaveAttribute('opacity', '1');
		await expect(page.getByRole('link', { name: 'Open the full map' })).toBeVisible();
		await expect(outside(page)).toHaveCount(0);

		await page.goto(profile);
		const uploader = page.getByTestId('avatar-uploader');
		await uploader
			.locator('input[type=file]')
			.setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PICTURE });
		await page.getByRole('button', { name: 'Use photo' }).click();
		await expect(uploader.getByRole('button', { name: 'Change photo' })).toBeVisible();
		const dates = await factEditor(page, 'dates');
		await dates.getByRole('button', { name: 'Died …' }).click();
		await dates.getByTestId('record-death').getByRole('button', { name: 'Save' }).click();
		await expect(dates.getByTestId('death')).toBeVisible();

		await page.goto(`/graph?center=${id}`);
		const late = node(page, new RegExp(`^${first} Stammbaum \\(deceased\\)$`));
		await expect(late.locator('image')).toHaveAttribute('href', /^\/media\/[^?]+\?thumb$/);
		await expect(late.locator('g')).toHaveAttribute('opacity', '0.7');
	});

	test('the server draws the tree on a phone and the explorer from 768 px', async ({
		page,
		browser,
		baseURL
	}) => {
		const context = await browser.newContext({
			baseURL,
			javaScriptEnabled: false,
			storageState: await page.context().storageState(),
			viewport: { width: 412, height: 915 }
		});
		try {
			const served = await context.newPage();
			await served.goto(`/graph?center=${ME_ID}`);
			await expect(tree(served)).toBeVisible();
			await expect(served.getByTestId('graph-explorer')).toBeHidden();
			await served.setViewportSize({ width: 1280, height: 800 });
			await expect(served.getByTestId('graph-explorer')).toBeVisible();
			await expect(tree(served)).toBeHidden();
		} finally {
			await context.close();
		}
	});

	test.describe('in German', () => {
		test.afterEach(async ({ page }) => {
			await page.goto('/settings');
			await page.getByRole('button', { name: 'English' }).click();
			await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
		});

		test('fits both phone widths in light and dark', async ({ page }) => {
			await page.goto('/settings');
			await page.getByRole('button', { name: 'Deutsch' }).click();
			await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
			await page.goto('/graph');
			await atPhoneLooks(page, async () => {
				await expect(page.getByRole('heading', { name: 'Rund um dich' })).toBeVisible();
				await expect(page.getByRole('link', { name: 'Ganzes Netz öffnen' })).toBeVisible();
				await expectFitsWidth(page);
			});
		});

		test('squeezes a single long role into its place', async ({ page }) => {
			await page.goto('/settings');
			await page.getByRole('button', { name: 'Deutsch' }).click();
			await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
			await page.goto('/graph');
			const role = page
				.getByRole('group', { name: /^Stammbaum rund um / })
				.locator('text.role')
				.filter({ hasText: 'Schwiegervater' });
			await expect(role).toHaveAttribute('textLength', '76');
			const slot = await role.evaluate((el: SVGTextElement) => el.getBBox().width);
			expect(slot).toBeLessThanOrEqual(78);
		});
	});
});

test.describe('on a desktop', () => {
	test.use({ viewport: { width: 1280, height: 800 } });

	test('keeps the explorer and draws no tree', async ({ page }) => {
		await signIn(page);
		await page.goto(`/graph?center=${ME_ID}`);
		await expect(explorer(page)).toBeVisible();
		await expect(tree(page)).toHaveCount(0);
		await page.goto(`/graph?center=${ME_ID}&full=1`);
		await expect(explorer(page)).toBeVisible();
		await expect(page.getByRole('link', { name: 'Family tree', exact: true })).toBeHidden();
	});
});
