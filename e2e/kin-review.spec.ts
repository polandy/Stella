import { expect, test, type Page } from '@playwright/test';
import { addPerson, fromPeopleMenu, openPerson, signIn } from './app';
import { LINK, seedHousehold } from './seed';

// The on-demand review on a person page (docs/dev/02 §2.4.1); links arrive by archive so no form raised them, and each case has its own family since answers are stored.

interface Family {
	parent: string;
	one: string;
	other: string;
}

/** Three people who share nothing with any other case in this file. */
const family = (parent: string, one: string, other: string): Family => ({
	parent: `${parent} Odermatt`,
	one: `${one} Odermatt`,
	other: `${other} Odermatt`
});

/** What the review should say about `other`, once the links below are in place. */
const claimOf = (f: Family) => `${f.parent} is a parent of ${f.other}`;

const first = (name: string) => name.split(' ')[0]!;
const last = (name: string) => name.split(' ')[1]!;

/** The rule's sentence names both facts and links every name, the offered person included (docs/dev/02 §2.4.1). */
const reasonOf = (f: Family) =>
	`${f.parent} is a parent of ${f.one}, and ${f.one} and ${f.other} are siblings.`;

/** Adds a person from their full name, through the real form. */
const add = (page: Page, name: string) => addPerson(page, first(name), last(name));

/** `parent` of `one`, sibling of `other`: the links arrive by archive, so what the review finds is its own. */
const aFamilyWithOneClaimStanding = (page: Page, f: Family) =>
	seedHousehold(
		page,
		[f.one, f.other, f.parent],
		[
			{ from: f.one, to: f.other, type: LINK.siblingOf },
			{ from: f.parent, to: f.one, type: LINK.parentOf }
		]
	);

/** `open` is set by the browser and survives a client navigation, so the state is asserted rather than the summary clicked blind. */
async function openDeclined(page: Page) {
	const drawer = page.getByTestId('kin-declined');
	if ((await drawer.getAttribute('open')) === null) await drawer.locator('summary').click();
	await expect(drawer).toHaveAttribute('open', '');
	return drawer;
}

/** Opens `other`'s page and presses the control that runs the rules. */
async function review(page: Page, f: Family) {
	await openPerson(page, new RegExp(f.other));
	await fromPeopleMenu(page, 'Check relationships');
	return page.getByTestId('kin-review');
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('asks what stands around one person when told to, and survives a reload', async ({ page }) => {
	const f = family('Heidi', 'Silvan', 'Ronja');
	await aFamilyWithOneClaimStanding(page, f);

	// Opened fresh: no panel until somebody asks for one.
	await openPerson(page, new RegExp(f.other));
	await expect(page.getByTestId('kin-review')).toHaveCount(0);

	await fromPeopleMenu(page, 'Check relationships');
	const panel = page.getByTestId('kin-review');
	await expect(panel).toContainText(claimOf(f));
	await expect(panel).toContainText(reasonOf(f));
	await expect(panel).toContainText('certain');
	await expect(panel).toContainText('1 open');

	// It hangs on the URL rather than on a flag in the client, so a reload keeps it open.
	await page.reload();
	await expect(page.getByTestId('kin-review')).toContainText(claimOf(f));
});

test('declining holds the no with who said it, and offering it again puts the claim back', async ({
	page
}) => {
	const f = family('Greti', 'Timo', 'Nadja');
	await aFamilyWithOneClaimStanding(page, f);
	const panel = await review(page, f);

	await panel
		.getByTestId('kin-suggestion')
		.filter({ hasText: claimOf(f) })
		.getByRole('button', { name: 'Decline' })
		.click();

	// The row goes at once but the answer is held until leaving sends it (docs/dev/02 §2.23); the toast says it is waiting.
	await expect(panel.getByTestId('kin-suggestion').filter({ hasText: claimOf(f) })).toHaveCount(0);
	await expect(page.getByTestId('toast-undo')).toBeVisible();

	await openPerson(page, new RegExp(f.other));
	await review(page, f);
	await expect(page.getByTestId('kin-review').getByTestId('kin-suggestion')).toHaveCount(0);
	await expect(page.getByTestId('kin-declined')).toContainText('1 declined suggestion');
	const declined = await openDeclined(page);
	await expect(declined).toContainText(claimOf(f));
	await expect(declined).toContainText(/declined on .+ by Demo Admin/);

	// A *no* is never a veto: the claim is worked out afresh, so its reason is there too.
	await declined.getByRole('button', { name: 'Offer again' }).click();
	const again = page.getByTestId('kin-review');
	await expect(again).toContainText(claimOf(f));
	await expect(again).toContainText(reasonOf(f));
});

test('accepting stores the link and stops offering it', async ({ page }) => {
	const f = family('Berta', 'Reto', 'Vroni');
	await aFamilyWithOneClaimStanding(page, f);
	const panel = await review(page, f);

	await panel
		.getByTestId('kin-suggestion')
		.filter({ hasText: claimOf(f) })
		.getByRole('button', { name: 'Accept' })
		.click();

	// Gone from the panel at once, with the way back in the toast and nothing written yet.
	await expect(panel.getByTestId('kin-suggestion').filter({ hasText: claimOf(f) })).toHaveCount(0);
	await expect(page.getByTestId('toast-undo')).toBeVisible();

	// Leaving sends it: then it stands in the entered list and is no longer a question.
	await openPerson(page, new RegExp(f.other));
	await expect(page.getByTestId('relationship-list')).toContainText(f.parent);
	await review(page, f);
	await expect(page.getByTestId('kin-review').getByTestId('kin-suggestion')).toHaveCount(0);
});

test('says so plainly when there is nothing to work out around someone', async ({ page }) => {
	// The control: a person with no family links, and the panel says nothing.
	await add(page, 'Beat Odermatt');
	await fromPeopleMenu(page, 'Check relationships');
	const panel = page.getByTestId('kin-review');
	await expect(panel).toContainText('Nothing open.');
	await expect(panel.getByTestId('kin-suggestion')).toHaveCount(0);
});
