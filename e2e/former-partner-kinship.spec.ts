import { expect, test, type Page } from './test';
import {
	addPerson,
	editPeople,
	openPerson,
	pickPerson,
	recordDeath,
	signIn,
	unfoldPeople
} from './app';
import { LINK, seedHousehold } from './seed';

// A former partnership stops carrying step-family (docs/dev/02 §2.4, §2.4.1); the demo has no step-family, so the family is invented.

const PARENT = { first: 'Gian', last: 'Casutt' };
const CHILD = { first: 'Elin', last: 'Casutt' };
const EX = { first: 'Vera', last: 'Moser' };

const fullName = (who: { first: string; last: string }) => `${who.first} ${who.last}`;

const enteredRow = (page: Page, otherName: string) =>
	page.getByTestId('relationship-list').locator('li').filter({ hasText: otherName });

/** Fills the *Add relationship* form on the open person and submits it. */
async function addLink(
	page: Page,
	fields: { type: string; person: string; status?: string }
): Promise<void> {
	await page.getByRole('button', { name: 'Add relationship' }).click();
	const form = page.locator('form[action="?/addRelationship"]');
	await form.locator('select[name=typeChoice]').selectOption({ label: fields.type });
	await pickPerson(form.getByLabel('Person'), fields.person);
	if (fields.status) await form.locator('select[name=status]').selectOption(fields.status);
	await form.getByRole('button', { name: 'Add', exact: true }).click();
	// The saved row is the signal: navigating away before it lands can overtake the save.
	await expect(enteredRow(page, fields.person)).toBeVisible();
}

test('stops naming an ex-partner a stepparent, without dropping the link', async ({ page }) => {
	await signIn(page);
	await addPerson(page, CHILD.first, CHILD.last);
	await addPerson(page, EX.first, EX.last);
	await addPerson(page, PARENT.first, PARENT.last);

	await addLink(page, { type: 'Parent of', person: fullName(CHILD) });
	await addLink(page, { type: 'Partner of', person: fullName(EX), status: 'current' });

	// The positive control for the disappearance below: Stella works out the stepparent.
	await openPerson(page, new RegExp(fullName(CHILD)));
	const derived = page.getByTestId('derived-kin');
	await expect(derived).toContainText('Step-parent');
	await expect(derived).toContainText(fullName(EX));

	// Gian and Vera separate: the row says so, and the worked-out stepparent goes with it.
	await openPerson(page, new RegExp(fullName(PARENT)));
	await editPeople(page);
	await enteredRow(page, fullName(EX)).getByRole('button', { name: 'Edit' }).click();
	const editor = page.locator('form[action="?/editRelationship"]');
	await editor.locator('select[name=status]').selectOption('former');
	await editor.getByRole('button', { name: 'Save' }).click();
	await expect(enteredRow(page, fullName(EX))).toContainText('former');

	await openPerson(page, new RegExp(fullName(CHILD)));
	// Elin's only worked-out relative came through that partnership, so the block is gone.
	await expect(page.getByTestId('derived-kin')).toHaveCount(0);
	// The partnership itself is untouched — a status is not a delete.
	await openPerson(page, new RegExp(fullName(PARENT)));
	await expect(enteredRow(page, fullName(EX))).toBeVisible();
});

test('keeps the step-family of a partner who has died, until the tie is set to former', async ({
	page
}) => {
	await signIn(page);
	const [parent, late, before, after] = [
		'Ladina Bezzola',
		'Curdin Bezzola',
		'Flurin Bezzola',
		'Seraina Bezzola'
	];
	await seedHousehold(
		page,
		[parent, late, before, after],
		[
			{ from: parent, to: late, type: LINK.partnerOf },
			{ from: parent, to: before, type: LINK.parentOf },
			{ from: parent, to: after, type: LINK.parentOf }
		],
		{ [late]: 'male' },
		[],
		[],
		[],
		{ [before]: '2010-05-05', [after]: '2024-05-05' }
	);
	const derived = page.getByTestId('derived-kin');

	// While he lives he is a stepfather to both, the control for what the death changes.
	await openPerson(page, new RegExp(after));
	// The stepfather and the sibling wait behind the fold together.
	await unfoldPeople(page);
	await expect(derived).toContainText(late);

	await openPerson(page, new RegExp(late));
	await recordDeath(page, '2021-03-03');

	await openPerson(page, new RegExp(before));
	await unfoldPeople(page);
	await expect(derived).toContainText('Stepfather');
	await expect(derived.getByRole('link', { name: `${late} (deceased)` })).toContainText('†');
	// Born after the death: no stepchild of his, and only the sibling is worked out.
	await openPerson(page, new RegExp(after));
	await expect(derived).toContainText(before);
	await expect(derived).not.toContainText(late);

	// Separated before he died: the row can still say so, and the step-family goes.
	await openPerson(page, new RegExp(parent));
	await expect(enteredRow(page, late)).toContainText('widowed');
	await editPeople(page);
	await enteredRow(page, late).getByRole('button', { name: 'Edit' }).click();
	const editor = page.locator('form[action="?/editRelationship"]');
	await editor.locator('select[name=status]').selectOption('former');
	await editor.getByRole('button', { name: 'Save' }).click();
	await expect(enteredRow(page, late)).toContainText('former');
	await openPerson(page, new RegExp(before));
	await expect(derived).toContainText(after);
	await expect(derived).not.toContainText(late);
});
