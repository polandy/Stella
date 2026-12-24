import { expect, test, type Page } from './test';
import { releaseSelfClaim, signIn, pickPerson } from './app';
import { atPhoneLooks } from './width';

// The phone's family tree on /graph (docs/dev/design/screens/graph.md), with Markus said to be the member's own person.

const ME = 'Markus Brunner';
const ME_ID = 'demo-c-markus';

async function sayIAm(page: Page, name: string): Promise<void> {
	await page.goto('/settings');
	await pickPerson(page.getByLabel('Which of these people is you'), name);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByText('Saved.')).toBeVisible();
}

const tree = (page: Page) => page.getByRole('img', { name: /^Family tree around / });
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
		});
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
			});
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
