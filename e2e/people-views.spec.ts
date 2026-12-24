import { expect, test, type Page } from './test';
import { addPerson, addTag, appReady, recordAction, signIn } from './app';
import { atPhoneLooks, expectFitsWidth } from './width';

// The strip over the three views of People (docs/dev/05 §5.4). It puts back the language and the person it adds.

const PAGES = [
	{ path: '/contacts', tab: 'List', deutsch: 'Liste' },
	{ path: '/circles', tab: 'Circles', deutsch: 'Kreise' },
	{ path: '/graph', tab: 'Family map', deutsch: 'Familiennetz' }
];

const strip = (page: Page) => page.getByTestId('people-views');

async function expectChosen(page: Page, name: string) {
	await expect(strip(page)).toHaveAccessibleName('People views');
	await expect(strip(page).getByRole('tab')).toHaveText(['List', 'Circles', 'Family map']);
	await expect(strip(page).getByRole('tab', { selected: true })).toHaveText(name);
	await expect(page.getByRole('tabpanel', { name })).toBeVisible();
}

async function open(page: Page, path: string) {
	await page.goto(path);
	await appReady(page);
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

for (const [device, viewport] of [
	['a phone', { width: 412, height: 915 }],
	['a desktop', { width: 1280, height: 800 }]
] as const) {
	test.describe(`on ${device}`, () => {
		test.use({ viewport });

		test('People shows the three views with List chosen', async ({ page }) => {
			await open(page, '/contacts');
			await expectChosen(page, 'List');
			await open(page, '/contacts?archived');
			await expectChosen(page, 'List');
		});

		for (const [path, list] of [
			['/contacts', 'people-directory'],
			['/circles', 'circle-cards']
		]) {
			test(`the strip stands between heading and list on ${path}`, async ({ page }) => {
				await open(page, path);
				const heading = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
				const views = (await strip(page).boundingBox())!;
				const below = (await page.getByTestId(list).boundingBox())!;
				expect(heading.y + heading.height).toBeLessThanOrEqual(views.y);
				expect(views.y + views.height).toBeLessThanOrEqual(below.y);
			});
		}

		test('Circles opens /circles with Circles chosen', async ({ page }) => {
			await open(page, '/contacts');
			await strip(page).getByRole('tab', { name: 'Circles' }).click();
			await expect(page).toHaveURL(/\/circles$/);
			await expectChosen(page, 'Circles');
		});

		test('Family map opens /graph with Family map chosen and the strip above the map', async ({
			page
		}) => {
			await open(page, '/contacts');
			await strip(page).getByRole('tab', { name: 'Family map' }).click();
			await expect(page).toHaveURL(/\/graph$/);
			await expectChosen(page, 'Family map');
			// A phone opens on the family tree, a wider screen on the explorer.
			await expect(
				viewport.width < 768
					? page.getByRole('group', { name: /^Family tree around / })
					: page.locator('canvas').first()
			).toBeVisible();
			const above = (await strip(page).boundingBox())!;
			const map = (await page.getByRole('tabpanel').boundingBox())!;
			expect(above.y + above.height).toBeLessThanOrEqual(map.y);
		});

		test('the arrow keys move through the views', async ({ page }) => {
			await open(page, '/contacts');
			await strip(page).getByRole('tab', { name: 'List' }).focus();
			for (const [key, path, name] of [
				['ArrowRight', /\/circles$/, 'Circles'],
				['ArrowRight', /\/graph$/, 'Family map'],
				['ArrowRight', /\/contacts$/, 'List'],
				['ArrowLeft', /\/graph$/, 'Family map']
			] as const) {
				await page.keyboard.press(key);
				await expect(page).toHaveURL(path);
				await expectChosen(page, name);
				await expect(strip(page).getByRole('tab', { name })).toBeFocused();
			}
		});
	});
}

test('the tag-filtered list keeps the strip with List chosen', async ({ page }) => {
	await addPerson(page, 'Vesna', 'Stripward');
	await addTag(page, 'Zzz-strip-tag');
	const own = page.url();

	await open(page, '/contacts');
	await page.getByTestId('tag-chips').getByRole('link', { name: 'Zzz-strip-tag' }).click();
	await expect(page).toHaveURL(/\/contacts\?tag=/);
	await expectChosen(page, 'List');

	// Deleted again, so the person and the tag do not reach a later spec.
	await page.goto(own);
	await recordAction(page, 'Delete for good');
	await page.getByRole('button', { name: 'Delete Vesna Stripward' }).click();
	await expect(page.getByRole('heading', { name: 'People' })).toBeVisible();
});

test('a circle’s own page and a person’s page have no strip', async ({ page }) => {
	for (const path of ['/circles/demo-circle-turnverein', '/contacts/demo-c-hans']) {
		await open(page, path);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(strip(page)).toHaveCount(0);
	}
});

test.describe('on a touch screen', () => {
	test.use({ hasTouch: true });

	async function expectStripFits(page: Page, names: string[]) {
		await expect(strip(page).getByRole('tab')).toHaveText(names);
		for (const tab of await strip(page).getByRole('tab').all()) {
			expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(44);
		}
		await expectFitsWidth(page);
	}

	test('no sideways scroll and every tab is 44 px high, in English', async ({ page }) => {
		for (const { path } of PAGES) {
			await open(page, path);
			await atPhoneLooks(page, () =>
				expectStripFits(
					page,
					PAGES.map((p) => p.tab)
				)
			);
		}
	});

	test.describe('in German', () => {
		// The choice lives in the shared profile and would otherwise reach every later spec.
		test.afterEach(async ({ page }) => {
			await page.goto('/settings');
			await page.getByRole('button', { name: 'English' }).click();
			await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
		});

		test('no sideways scroll and every tab is 44 px high, in German', async ({ page }) => {
			await page.goto('/settings');
			await page.getByRole('button', { name: 'Deutsch' }).click();
			await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
			for (const { path } of PAGES) {
				await page.goto(path);
				await expect(strip(page)).toHaveAccessibleName('Ansichten der Menschen');
				await atPhoneLooks(page, () =>
					expectStripFits(
						page,
						PAGES.map((p) => p.deutsch)
					)
				);
			}
		});
	});
});

for (const viewport of [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
]) {
	test(`nothing reaches past a ${viewport.width}px viewport`, async ({ page }) => {
		await page.setViewportSize(viewport);
		for (const { path, tab } of PAGES) {
			await open(page, path);
			await expectChosen(page, tab);
			await expectFitsWidth(page);
		}
	});
}
