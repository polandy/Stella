import { expect, FIXED_NOW, test, type Page } from './test';
import { appReady, signIn } from './app';
import { LINK, personIdOf, seedHousehold } from './seed';
import { expectFitsWidth } from './width';

const SIZES = [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
];

// Another giver's gift reads *Done* (docs/dev/02 §2.25.9).

test.use({ shiftedDate: false });

// Who does it decides the word on the list and the Christmas card: Done for another giver, Bought for the household (docs/dev/02 §2.25.9, D17).

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** Gives the idea on the open person page to an outside giver the card suggests. */
async function assignTo(page: Page, idea: string, giver: string): Promise<void> {
	const row = page
		.locator('#section-gifts')
		.getByTestId('gift-ideas')
		.locator('li', { hasText: idea });
	await row.getByTestId('gift-assign-open').click();
	const assign = row.getByTestId('gift-assign');
	const field = assign.getByTestId('gift-giver');
	await field.getByRole('combobox').fill(giver);
	await field.getByRole('option').filter({ hasText: giver }).first().click();
	await assign.getByRole('button', { name: 'Assign', exact: true }).click();
	await expect(row.getByTestId('gift-giver-line')).toHaveText(`${giver} is giving it`);
}

test('another giver’s idea reads Done, the household’s Bought, on the list and the Christmas card', async ({
	page
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const letters = runLetters();
	const first = `Ottmar${letters}`;
	const name = `${first} Erledigt`;
	const aunt = `Gerda Erledigt${letters}`;
	const outside = `Aunt idea ${letters}`;
	const own = `Own idea ${letters}`;
	await seedHousehold(
		page,
		[name, aunt],
		[{ from: name, to: aunt, type: LINK.siblingOf }],
		{},
		[],
		[],
		[],
		{},
		{},
		{},
		{ [name]: [{ title: outside }, { title: own }] }
	);
	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);
	await assignTo(page, outside, aunt);

	for (const size of SIZES) {
		await page.setViewportSize(size);
		// The person's list, then the Christmas card of the occasion view.
		await page.goto('/gifts?view=person');
		await appReady(page);
		const idea = (title: string) => page.locator('li', { hasText: title }).last();
		await expect(idea(outside).getByRole('button', { name: 'Done', exact: true })).toBeVisible();
		await expect(idea(outside).getByRole('button', { name: /^Bought/ })).toHaveCount(0);
		await expect(idea(own).getByRole('button', { name: /^Bought/ })).toBeVisible();
		await expect(idea(own).getByRole('button', { name: 'Done', exact: true })).toHaveCount(0);
		await expectFitsWidth(page);

		await page.goto('/gifts?view=occasion');
		await appReady(page);
		const card = page.getByTestId('gift-christmas-person').filter({ hasText: first });
		await card.getByRole('button', { name: /^Gifts for / }).click();
		const line = (title: string) =>
			card.getByTestId('gift-christmas-gift').filter({ hasText: title });
		await expect(line(outside).getByRole('button', { name: 'Done', exact: true })).toBeVisible();
		await expect(line(outside).getByRole('button', { name: /^Bought/ })).toHaveCount(0);
		await expect(line(own).getByRole('button', { name: /^Bought/ })).toBeVisible();
		await expect(line(own).getByRole('button', { name: 'Done', exact: true })).toHaveCount(0);
		await expectFitsWidth(page);
	}
});
