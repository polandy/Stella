import { expect, test, type Page } from './test';
import { openPerson, pickPerson, recordDeath, signIn, unfoldPeople } from './app';
import { LINK, seedHousehold } from './seed';

// Derived kinship and propagation suggestions (docs/dev/02 §2.4.1), on the demo's three-generation Brunner/Keller family.

// Through `openPerson`, which waits for the shell: *Add relationship* is a JavaScript control.
async function openPeopleTab(page: Page, name: RegExp): Promise<void> {
	await openPerson(page, name);
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('names the relatives nobody entered, saying who each comes through', async ({ page }) => {
	await openPeopleTab(page, /Lena Brunner/);
	// Lena has more worked-out relatives than a folded card shows.
	await unfoldPeople(page);
	const derived = page.getByTestId('derived-kin');

	// Lena's grandmother Ursula, through her mother Sandra: nobody wrote it down.
	await expect(derived).toContainText('Grandmother');
	await expect(derived).toContainText('Ursula Keller-Marti');
	await expect(derived).toContainText('via Sandra Brunner-Keller');
	// Sandra's sister and Markus's brother, and the brother's child one step further out.
	await expect(derived).toContainText('Aunt');
	await expect(derived).toContainText('Corinne Keller');
	await expect(derived).toContainText('Uncle');
	await expect(derived).toContainText('Daniel Brunner');
	await expect(derived).toContainText('Cousin');
	await expect(derived).toContainText('Timo Brunner');

	// A stored link keeps its wording and is never inferred again: Hans is listed above, not among the derived.
	await expect(
		page.getByTestId('relationship-list').locator('li').filter({ hasText: 'Hans Brunner' })
	).toContainText('Grandfather');
	await expect(derived).not.toContainText('Hans Brunner');
});

test('says nothing it cannot back: no derived relatives for someone with no family links', async ({
	page
}) => {
	await openPeopleTab(page, /Beat Steiner/);
	await expect(page.getByTestId('derived-kin')).toHaveCount(0);
});

// Every Brunner child already has two parents (docs/dev/02 §2.4), so this case restores its own siblings by archive; no other spec may use them.
test('offers the links a new parent implies, and writes only the one confirmed', async ({
	page
}) => {
	await seedHousehold(
		page,
		['Rahel Gisler', 'Silvan Gisler', 'Thea Gisler'],
		[
			{ from: 'Rahel Gisler', to: 'Silvan Gisler', type: LINK.siblingOf },
			{ from: 'Rahel Gisler', to: 'Thea Gisler', type: LINK.siblingOf }
		]
	);

	// The one parent, entered by hand from Rahel's page.
	await openPeopleTab(page, /Rahel Gisler/);
	await page.getByRole('button', { name: 'Add relationship' }).click();
	const editor = page.locator('form[action="?/addRelationship"]');
	await editor.locator('select[name=typeChoice]').selectOption({ label: 'Child of' });
	await pickPerson(editor.getByLabel('Person'), 'Vreni Zbinden');
	await editor.getByRole('button', { name: 'Add', exact: true }).click();
	// The stored list, not the card: the form's own chip names the person until it closes.
	await expect(page.getByTestId('relationship-list')).toContainText('Vreni Zbinden');

	// Rahel's sister and brother follow from it, each with the reason and its own confirmation.
	const proposals = page.getByTestId('kin-proposals');
	await expect(proposals).toContainText('Vreni Zbinden is a parent of Silvan Gisler');
	await expect(proposals).toContainText(
		'Vreni Zbinden is a parent of Rahel Gisler, and Rahel Gisler and Silvan Gisler are siblings.'
	);
	await expect(proposals).toContainText('Vreni Zbinden is a parent of Thea Gisler');

	await proposals
		.getByTestId('kin-suggestion')
		.filter({ hasText: 'Silvan Gisler' })
		.getByRole('button', { name: 'Accept' })
		.click();

	// Held, not written (docs/dev/02 §2.23): the confirmed row leaves at once and the other stays put; a reload used to make the block jump.
	const rowFor = (name: string) =>
		page.getByTestId('kin-proposals').getByTestId('kin-suggestion').filter({ hasText: name });
	await expect(rowFor('Silvan Gisler')).toHaveCount(0);
	await expect(rowFor('Thea Gisler')).toHaveCount(1);
	await expect(page.getByTestId('toast-undo')).toBeVisible();

	// Leaving sends it, and only the confirmed link was written: it is on Silvan's page, not Thea's.
	await openPeopleTab(page, /Silvan Gisler/);
	await expect(page.locator('#section-relationships')).toContainText('Vreni Zbinden');
	await openPeopleTab(page, /Thea Gisler/);
	await expect(page.locator('#section-relationships')).not.toContainText('Vreni Zbinden');
});

test('keeps the in-laws after a death, and marks whoever has died with a dagger', async ({
	page
}) => {
	const [anna, karl, rosa] = ['Aita Planta', 'Duri Planta', 'Mengia Planta'];
	await seedHousehold(
		page,
		[anna, karl, rosa],
		[
			{ from: anna, to: karl, type: LINK.spouseOf },
			{ from: rosa, to: karl, type: LINK.parentOf }
		],
		{ [karl]: 'male', [rosa]: 'female' },
		[],
		[],
		[rosa]
	);
	await openPeopleTab(page, /Duri Planta/);
	await recordDeath(page);

	await openPeopleTab(page, /Aita Planta/);
	const derived = page.getByTestId('derived-kin');
	const mother = derived.getByRole('link', { name: `${rosa} (deceased)` });
	await expect(mother).toContainText('†');
	await expect(mother).toContainText(`Mother-in-law · via ${karl}`);
	const husband = page
		.getByTestId('relationship-list')
		.getByRole('link', { name: `${karl} (deceased)` });
	await expect(husband).toContainText('†');
	await expect(husband).toContainText('Husband · widowed');

	// Their own page names the living without one.
	await openPeopleTab(page, /Duri Planta/);
	await expect(
		page.getByTestId('relationship-list').getByRole('link', { name: anna, exact: true })
	).not.toContainText('†');
});
