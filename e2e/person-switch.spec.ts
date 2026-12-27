import { expect, test, type Page } from './test';
import { addTag, appReady, identityRow, profileRow, signIn } from './app';
import { LINK, seedHousehold } from './seed';
import { FITTED_SIZES, expectFitsWidth } from './width';

// What is open on one person's page never follows to the next (docs/dev/02 §2.2); two seeded people hold the same facts, so each form has a place to reappear in.

const FROM = 'Quirin Umsteiger';
const TO = 'Selma Umsteiger';

interface OpenForm {
	name: string;
	open: (page: Page) => Promise<void>;
	form: (page: Page) => ReturnType<Page['locator']>;
}

const quickAction = (page: Page, name: string) =>
	page.getByTestId('identity-actions').getByRole('link', { name });

const FORMS: OpenForm[] = [
	{
		name: 'description',
		open: async (page) => {
			await page.getByRole('button', { name: 'Add a description' }).click();
			await page.getByRole('textbox', { name: 'Edit description' }).fill('only about one of them');
		},
		form: (page) => page.getByRole('textbox', { name: 'Edit description' })
	},
	{
		name: 'name',
		open: (page) => page.getByRole('button', { name: TO, exact: true }).click(),
		form: (page) => page.getByRole('textbox', { name: 'Shown as' })
	},
	{
		name: 'job',
		open: (page) =>
			page
				.getByRole('button')
				.filter({ has: page.getByTestId('person-job') })
				.click(),
		form: (page) => page.getByTestId('job-editor')
	},
	{
		name: 'tags',
		open: async (page) => {
			const row = await profileRow(page, 'Tags');
			await row.getByRole('button', { name: 'Add' }).click();
		},
		form: (page) => page.getByPlaceholder('Tag name')
	},
	{
		name: 'contact field',
		open: async (page) => {
			const row = await profileRow(page, 'Contact');
			await row.getByRole('button', { name: 'Add' }).click();
		},
		form: (page) => page.locator('form[action="?/addField"]')
	},
	{
		name: 'gift idea',
		open: (page) => quickAction(page, 'Gift idea').click(),
		form: (page) => page.locator('form[action="?/addGift"]')
	},
	{
		name: 'outing',
		open: (page) =>
			page.locator('#section-plans').getByRole('button', { name: 'Idea', exact: true }).click(),
		form: (page) => page.locator('form[action="?/addPlan"]')
	},
	{
		name: 'to-do',
		open: (page) => quickAction(page, 'To-do').click(),
		form: (page) => page.locator('form[action="?/addTodo"]')
	},
	{
		name: 'add relationship',
		open: (page) => page.getByRole('button', { name: 'Add relationship' }).click(),
		form: (page) => page.locator('form[action="?/addRelationship"]')
	}
];

const heading = (page: Page, name: string) => page.getByRole('heading', { name, level: 1 });

/** Gives the person on screen the tag and the phone number the two rows need to be listed. */
async function fillRows(page: Page): Promise<void> {
	await addTag(page, 'Switcher');
	const contact = await profileRow(page, 'Contact');
	await contact.getByRole('button', { name: 'Add' }).click();
	await contact.getByRole('textbox', { name: 'Value' }).fill('+41 31 000 00 00');
	await contact.getByRole('button', { name: 'Add', exact: true }).last().click();
	await expect(contact).toContainText('+41 31 000 00 00');
}

/** Reaches `TO` from `FROM` without a page load, so *Back* stays in the same document. */
async function followTheLink(page: Page, fromUrl: string): Promise<void> {
	await page.goto(fromUrl);
	await appReady(page);
	await page.locator('#section-relationships').getByRole('link', { name: TO }).first().click();
	await expect(heading(page, TO)).toBeVisible();
}

test('no open form or draft follows to another person', async ({ page }) => {
	// Nine forms, each from a fresh page load.
	test.slow();
	await signIn(page);
	await seedHousehold(
		page,
		[FROM, TO],
		[{ from: FROM, to: TO, type: LINK.friendOf }],
		{},
		[],
		[],
		[],
		{},
		{ [FROM]: { title: 'Lotse' }, [TO]: { title: 'Lotse' } }
	);
	await page.goto('/contacts');
	await page.getByRole('link', { name: FROM }).first().click();
	await expect(heading(page, FROM)).toBeVisible();
	const fromUrl = page.url();
	await appReady(page);
	await fillRows(page);
	await followTheLink(page, fromUrl);
	await fillRows(page);

	for (const { name, open, form } of FORMS) {
		await test.step(name, async () => {
			await followTheLink(page, fromUrl);
			await open(page);
			await expect(form(page), name).toBeVisible();
			await page.goBack();
			await expect(heading(page, FROM)).toBeVisible();
			await expect.soft(form(page), `${name} stayed open`).toHaveCount(0);
		});
	}

	// The description of the person arrived at is still its own: nothing was carried there to save.
	await expect(page.getByRole('button', { name: 'Add a description' })).toBeVisible();
	await identityRow(page, page.locator('[data-identity-row="tags"]'));
	for (const size of FITTED_SIZES) {
		await page.setViewportSize(size);
		await expectFitsWidth(page);
	}
});
