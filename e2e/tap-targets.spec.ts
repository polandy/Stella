import { expect, test, type Locator, type Page } from './test';
import { addPerson, appReady, fillDate, signIn } from './app';

// Hit areas (docs/dev/05 §5.9): on a phone a small control answers a 44 px square; the density follows the width (docs/dev/05 §5.8).

const MIN_HIT = 44;

/** The size a control answers a tap in: its own box, or the square its ::after reaches past it. */
async function hitArea(target: Locator): Promise<{ width: number; height: number }> {
	return target.evaluate((el) => {
		const own = el.getBoundingClientRect();
		const after = getComputedStyle(el, '::after');
		const reach = (value: string, fallback: number) =>
			after.content === 'none' ? fallback : Number.parseFloat(value) || fallback;
		return {
			width: Math.max(own.width, reach(after.width, 0)),
			height: Math.max(own.height, reach(after.height, 0))
		};
	});
}

async function expectTappable(target: Locator): Promise<void> {
	await expect(target).toBeVisible();
	const { width, height } = await hitArea(target);
	expect(width).toBeGreaterThanOrEqual(MIN_HIT);
	expect(height).toBeGreaterThanOrEqual(MIN_HIT);
}

async function writeMoment(page: Page): Promise<void> {
	await page.getByRole('link', { name: 'Open journal' }).click();
	await appReady(page);
	await page.getByRole('button', { name: 'Write a moment' }).click();
	const form = page.locator('form[action="?/save"]');
	await fillDate(form, 'Day', '2025-08-02');
	await form
		.getByRole('textbox', { name: 'Moment', exact: true })
		.fill('Im Marzili gebadet #Tapziel ');
	await page.getByRole('button', { name: 'Save moment' }).click();
	await expect(form).toBeHidden();
}

test.describe('on a phone', () => {
	test.use({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });

	test.beforeEach(async ({ page }) => {
		await signIn(page);
	});

	test('a to-do tick, a moment’s edit and delete and an inline #tag each answer a 44 px square', async ({
		page
	}) => {
		await addPerson(page, 'Tapia', 'Hitbox');
		const card = page.locator('#section-todos');
		await card.getByRole('button', { name: 'Add', exact: true }).click();
		const todo = card.getByTestId('todo-form');
		await todo.getByLabel('What is still to do?').fill('Tap me');
		await todo.getByRole('button', { name: 'Save' }).click();
		// The label around the box carries the square; an input has no ::after.
		await expectTappable(page.getByTestId('todo-tick').locator('xpath=..'));

		await writeMoment(page);
		await expectTappable(page.getByRole('button', { name: 'Edit moment' }));
		await expectTappable(page.getByRole('button', { name: 'Delete moment' }));
		await expectTappable(page.locator('.note-body a.hashtag', { hasText: '#Tapziel' }));
	});

	test('an inline @-mention in a note answers a 44 px square', async ({ page }) => {
		await addPerson(page, 'Mentia', 'Hitbox');
		await page.getByRole('button', { name: 'Add note' }).click();
		const field = page.getByRole('textbox', { name: 'Note' });
		await field.fill('Briefkasten mit ');
		await field.pressSequentially('@Kurt');
		await page.getByTestId('mention-picker').getByRole('option', { name: 'Kurt Lehmann' }).click();
		await page.getByRole('button', { name: 'Add note' }).click();
		await expect(page.getByTestId('toast-notice')).toContainText('Saved');
		await expectTappable(page.locator('.note-body a.mention').first());
	});

	test('the map starts spacious on a phone', async ({ page }) => {
		await page.goto('/graph?center=demo-c-hans');
		await expect(page.getByRole('application', { name: 'Relationship map' })).toBeVisible();
		await page.getByRole('button', { name: 'Filter' }).click();
		await expect(page.getByRole('menuitemradio', { name: 'Spacious' })).toHaveAttribute(
			'aria-checked',
			'true'
		);
	});
});

test.describe('on a desktop', () => {
	test.use({ viewport: { width: 1440, height: 900 } });

	test.beforeEach(async ({ page }) => {
		await signIn(page);
	});

	test('the map starts at the comfortable default', async ({ page }) => {
		await page.goto('/graph?center=demo-c-hans');
		await expect(page.getByRole('application', { name: 'Relationship map' })).toBeVisible();
		await page.getByRole('button', { name: 'Filter' }).click();
		await expect(page.getByRole('menuitemradio', { name: 'Comfortable' })).toHaveAttribute(
			'aria-checked',
			'true'
		);
	});
});
