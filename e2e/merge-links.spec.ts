import { expect, test, type Page } from './test';
import { appReady, fillDate, pickPerson, recordAction, signIn } from './app';
import { LINK, personIdOf, seedHousehold } from './seed';
import { expectFitsWidth } from './width';

// A merge's links both records had (docs/dev/02 §2.2, docs/dev/03 §relationship); ids sort the third people between merged and survivor, where a symmetric link was once left unsorted.

const survivor = 'Zilla Vonrufs';
const merged = 'Agnes Vonrufs';
const both = 'Mauro Gubler';
const theirs = 'Nina Allenspach';

async function openSeeded(page: Page, name: string): Promise<void> {
	await page.goto(`/contacts/${personIdOf(name)}`);
	await expect(page.getByRole('heading', { name })).toBeVisible();
	await appReady(page);
}

const storedRow = (page: Page, name: string) =>
	page.getByTestId('relationship-list').locator('li').filter({ hasText: name });

async function addFriend(page: Page, person: string): Promise<void> {
	await page.getByRole('button', { name: 'Add relationship' }).click();
	const form = page.locator('form[action="?/addRelationship"]');
	await form.locator('select[name=typeChoice]').selectOption({ label: 'Friend of' });
	await pickPerson(form.getByLabel('Person'), person);
	await form.getByRole('button', { name: 'Add', exact: true }).click();
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('folds a link both records had into one, and refuses it again from either end', async ({
	page
}) => {
	await seedHousehold(
		page,
		[survivor, merged, both, theirs],
		// Seeded in stored order, so the setting is the same whether or not a restore would turn it round.
		[
			{ from: both, to: survivor, type: LINK.friendOf },
			{ from: merged, to: both, type: LINK.friendOf },
			{ from: merged, to: theirs, type: LINK.friendOf }
		]
	);
	await openSeeded(page, survivor);

	await recordAction(page, 'Merge someone into this person');
	const form = page.locator('form[action="?/merge"]');
	await pickPerson(form.getByLabel('Who is the same person?'), merged);
	await form.getByRole('button', { name: `Merge into ${survivor}` }).click();
	await expect(page.getByTestId('record-confirm')).toHaveCount(0);

	// The merged record's own link shows the list has settled, and the shared one is there once.
	await openSeeded(page, survivor);
	await expect(storedRow(page, theirs)).toHaveCount(1);
	await expect(storedRow(page, both)).toHaveCount(1);

	// Adding it again is refused, from the survivor's page and from the other end.
	await addFriend(page, both);
	await expect(page.locator('#section-relationships')).toContainText(
		'That relationship already exists.'
	);
	await openSeeded(page, survivor);
	await expect(storedRow(page, both)).toHaveCount(1);

	await openSeeded(page, theirs);
	await expect(storedRow(page, survivor)).toHaveCount(1);
	await addFriend(page, survivor);
	await expect(page.locator('#section-relationships')).toContainText(
		'That relationship already exists.'
	);
	await openSeeded(page, theirs);
	await expect(storedRow(page, survivor)).toHaveCount(1);
});

test('leaves the survivor out of the people of their own interaction', async ({ page }) => {
	// Kept to this case: the names say nothing about the id order the links above rely on.
	const keep = 'Gaudenz Kobelt';
	const gone = 'Mirjam Kobelt';
	const along = 'Mirjam Hunkeler';
	const title = `Kobelt barbecue ${Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => (b % 10).toString()).join('')}`;
	await seedHousehold(page, [keep, gone, along]);
	await openSeeded(page, keep);

	// A touchpoint about the survivor, with the record merged away along — and a control.
	const story = page.locator('#section-story');
	await story.getByRole('button', { name: 'Log contact' }).click();
	await story.getByLabel('Kind').selectOption('met');
	await fillDate(story, 'Day', '2026-09-12');
	await story.getByPlaceholder('What happened? (optional)').fill(title);
	await pickPerson(story.getByLabel('Who else was there?'), gone);
	await pickPerson(story.getByLabel('Who else was there?'), along);
	await story.getByRole('button', { name: 'Log interaction' }).click();
	const touchpoint = story.locator('[data-story-item]', { hasText: title });
	await expect(touchpoint.getByRole('link', { name: gone })).toHaveCount(1);

	await recordAction(page, 'Merge someone into this person');
	const form = page.locator('form[action="?/merge"]');
	await pickPerson(form.getByLabel('Who is the same person?'), gone);
	await form.getByRole('button', { name: `Merge into ${keep}` }).click();
	await expect(page.getByTestId('record-confirm')).toHaveCount(0);

	await openSeeded(page, keep);
	// Positive control: the other participant is still listed, so an empty list cannot pass.
	await expect(touchpoint.getByRole('link', { name: along })).toHaveCount(1);
	await expect(touchpoint.getByRole('link', { name: keep })).toHaveCount(0);
	await expect(touchpoint.getByRole('link', { name: gone })).toHaveCount(0);
});

test('reads the marriage as widowed when the record merged away said dead', async ({ page }) => {
	// Its own names, as the cases above keep theirs.
	const keep = 'Verena Hostettler';
	const gone = 'Vreni Hostettler';
	const spouse = 'Ueli Hostettler';
	await seedHousehold(
		page,
		[keep, gone, spouse],
		[{ from: gone, to: spouse, type: LINK.spouseOf }],
		{},
		[],
		[],
		[gone]
	);
	await openSeeded(page, keep);

	await recordAction(page, 'Merge someone into this person');
	const form = page.locator('form[action="?/merge"]');
	await pickPerson(form.getByLabel('Who is the same person?'), gone);
	await form.getByRole('button', { name: `Merge into ${keep}` }).click();
	await expect(page.getByTestId('record-confirm')).toHaveCount(0);

	await openSeeded(page, spouse);
	await expect(storedRow(page, keep)).toContainText('widowed');
	for (const viewport of [
		{ width: 360, height: 800 },
		{ width: 390, height: 844 },
		{ width: 1194, height: 834 }
	]) {
		await page.setViewportSize(viewport);
		await expectFitsWidth(page);
	}
});
