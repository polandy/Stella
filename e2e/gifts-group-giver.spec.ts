import { expect, test, type Page } from './test';
import { appReady, pickPerson, signIn } from './app';
import { LINK, personIdOf, seedHousehold } from './seed';

// Who gives an idea for several (docs/dev/02 §2.25.11): once when noting it, or later for all nobody gives yet.

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** Two children of one parent, and a grandmother to give. */
async function family(page: Page) {
	const letters = runLetters();
	const [anna, mia, ben, oma] = ['Anna', 'Mia', 'Ben', 'Oma'].map(
		(first) => `${first} Geber${letters}`
	) as [string, string, string, string];
	await seedHousehold(
		page,
		[anna, mia, ben, oma],
		[mia, ben].map((child) => ({ from: anna, to: child, type: LINK.parentOf }))
	);
	return { letters, anna, mia, ben, oma };
}

/** The form for several, filled for Anna's children. */
async function several(page: Page, names: { anna: string; mia: string }, title: string) {
	await page.goto(`/gifts/several?for=${personIdOf(names.mia)}`);
	await appReady(page);
	const form = page.getByTestId('gift-group-form');
	await form.getByLabel('What?').fill(title);
	await form.getByRole('button', { name: `Children of ${names.anna}` }).click();
	return form;
}

const giftsOf = async (page: Page, name: string) => {
	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);
	return page.locator('#section-gifts');
};

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('a giver named once when noting the idea gives it to each of them', async ({ page }) => {
	const names = await family(page);
	const form = await several(page, names, `Puzzle ${names.letters}`);
	await form.getByRole('button', { name: 'Note or link' }).click();
	const giver = form.getByTestId('gift-giver');
	await pickPerson(giver.getByRole('combobox'), names.oma);
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByText('Noted for 2')).toBeVisible();

	for (const child of [names.mia, names.ben]) {
		const card = await giftsOf(page, child);
		await expect(card.getByText(`${names.oma} is giving it`)).toBeVisible();
	}
});

test('who has it: a giver for every idea nobody gives yet, the given one left as it is', async ({
	page
}) => {
	const names = await family(page);
	const form = await several(page, names, `Drum ${names.letters}`);
	await form.getByRole('button', { name: 'Save' }).click();
	await expect(page).toHaveURL(new RegExp(`/contacts/${personIdOf(names.mia)}#section-gifts$`));

	await page.locator('#section-gifts').getByTestId('gift-also-for').click();
	const panel = page.getByTestId('gift-group-panel');
	const ben = panel.locator(
		`[data-testid="group-member"][data-contact="${personIdOf(names.ben)}"]`
	);
	await ben.getByRole('button', { name: 'Mark as given…' }).click();
	await ben.getByRole('button', { name: 'Mark as given', exact: true }).click();
	await expect(ben).toContainText('given');

	await panel.getByRole('button', { name: 'Assign…' }).click();
	const assign = panel.getByTestId('gift-group-giver');
	await expect(assign.getByTestId('gift-group-giver-left')).toHaveText(
		`Left as they are (bought, given or taken): ${names.ben}`
	);
	await expect(assign.getByRole('button', { name: 'Assign' })).toBeDisabled();
	await pickPerson(assign.getByRole('combobox'), names.oma);
	await assign.getByRole('button', { name: 'Assign' }).click();
	await expect(page.getByText('Assigned for 1')).toBeVisible();
	// Nobody is left to set.
	await expect(panel.getByRole('button', { name: 'Assign…' })).toBeDisabled();

	const card = await giftsOf(page, names.mia);
	await expect(card.getByText(`${names.oma} is giving it`)).toBeVisible();
	const given = await giftsOf(page, names.ben);
	await given.getByRole('tab', { name: /^Given/ }).click();
	await expect(given.getByText(`Drum ${names.letters}`)).toBeVisible();
	await expect(given).not.toContainText(names.oma);
});
