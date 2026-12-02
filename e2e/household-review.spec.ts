import { expect, test, type Locator, type Page } from '@playwright/test';
import { CLAIMS_PER_GROUP } from '../src/lib/suggestions/paging';
import { openPerson, signIn } from './app';
import { LINK, seedHousehold } from './seed';

// The household relationship review (docs/dev/02 §2.4.1, docs/dev/04 ADR-010); never a total, and each case searches its own surname, unique to it, since the list is paged and shared.

const REVIEW = '/settings/relationships';

interface Family {
	surname: string;
	parent: string;
	one: string;
	other: string;
}

const family = (surname: string, parent: string, one: string, other: string): Family => ({
	surname,
	parent: `${parent} ${surname}`,
	one: `${one} ${surname}`,
	other: `${other} ${surname}`
});

/** The review, narrowed to one family — the pager's list rather than the household's. */
const reviewFor = (f: Family) => `${REVIEW}?review&q=${f.surname}`;

/** The sentence the household screen should carry, once the links below are in place. */
const claimOf = (f: Family) => `${f.parent} is a parent of ${f.other}`;

/** The rule's sentence names both facts and links every name, the offered person included (docs/dev/02 §2.4.1). */
const reasonOf = (f: Family) =>
	`${f.parent} is a parent of ${f.one}, and ${f.one} and ${f.other} are siblings.`;

/** An unanswered claim nobody opened (parent of `one`, sibling of `other`), restored by archive so no page write ever raised it. */
const aFamilyNobodyHasAnsweredFor = (page: Page, f: Family) =>
	seedHousehold(
		page,
		[f.one, f.other, f.parent],
		[
			{ from: f.one, to: f.other, type: LINK.siblingOf },
			{ from: f.parent, to: f.one, type: LINK.parentOf }
		]
	);

/** The one row this case is about, out of however many the household has. */
const rowFor = (page: Page, f: Family) =>
	page.getByTestId('kin-suggestion').filter({ hasText: claimOf(f) });

/** Runs the rules over everyone, then narrows the page to this case's family. */
async function checkEveryone(page: Page, f: Family): Promise<void> {
	await page.goto(reviewFor(f));
	await expect(rowFor(page, f)).toContainText(claimOf(f));
}

/** `open` is set by the browser and survives a client navigation, so the state is asserted rather than the summary clicked blind. */
async function openDeclined(page: Page) {
	const drawer = page.getByTestId('kin-declined');
	if ((await drawer.getAttribute('open')) === null) await drawer.locator('summary').click();
	await expect(drawer).toHaveAttribute('open', '');
	return drawer;
}

/** The app scrolls its own element, not the window, so the scroller is found at runtime; the end gives a leaving row room to give back. */
const scrollListToEnd = (page: Page) =>
	page.evaluate(() => {
		let node = document.querySelector('[data-testid="kin-suggestion"]')?.parentElement ?? null;
		while (node && node.scrollHeight <= node.clientHeight) node = node.parentElement;
		if (!node) return 0;
		node.scrollTop = node.scrollHeight;
		return Math.round(node.scrollTop);
	});

/** Where something sits in the viewport — the number that says whether it moved under a finger. */
const viewportTop = async (locator: Locator) => Math.round((await locator.boundingBox())!.y);

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('finds a claim from Settings that no member opened a profile for', async ({ page }) => {
	const f = family('Ammann', 'Marlis', 'Silvan', 'Ronja');
	await aFamilyNobodyHasAnsweredFor(page, f);

	// Closed, the screen runs nothing: it offers the one control and says as much.
	await page.goto(REVIEW);
	await expect(page.getByRole('heading', { name: 'Check relationships' })).toBeVisible();
	await expect(page.getByText('Nothing checked yet')).toBeVisible();
	await expect(page.getByTestId('kin-suggestion')).toHaveCount(0);

	await page.getByRole('link', { name: 'Check all relationships' }).click();
	await expect(page).toHaveURL(/\/settings\/relationships\?review/);

	await page.goto(reviewFor(f));
	await expect(rowFor(page, f)).toContainText(claimOf(f));
	await expect(rowFor(page, f)).toContainText(reasonOf(f));

	// Filed under the child, and every mention of their name (heading, claim, reason) is a link (docs/dev/02 §2.4.1).
	const card = page.locator('main section').filter({ hasText: claimOf(f) });
	const toTheChild = card.getByRole('link', { name: new RegExp(f.other) });
	await expect(toTheChild).toHaveCount(3);
	for (const link of await toTheChild.all()) {
		await expect(link).toHaveAttribute('href', /\/contacts\//);
	}
});

test('declining on the household screen holds the no, and offering it again brings it back', async ({
	page
}) => {
	const f = family('Zingg', 'Gertrud', 'Timo', 'Nadja');
	await aFamilyNobodyHasAnsweredFor(page, f);
	await checkEveryone(page, f);

	await rowFor(page, f).getByRole('button', { name: 'Decline' }).click();

	// The row goes at once and the answer is held: the toast says so and the URL is unchanged.
	await expect(rowFor(page, f)).toHaveCount(0);
	await expect(page.getByTestId('toast-undo')).toBeVisible();
	await expect(page).toHaveURL(new RegExp(`q=${f.surname}`));

	// A client navigation closes the window and sends it, the seam every deferred removal is tested through.
	await openPerson(page, new RegExp(f.other));
	await page.goto(reviewFor(f));
	await expect(rowFor(page, f)).toHaveCount(0);

	// Declined with who and when, and still gone after the rules run again.
	const declined = await openDeclined(page);
	const declinedRow = declined.getByRole('listitem').filter({ hasText: claimOf(f) });
	await expect(declinedRow).toContainText(/declined on .+ by Demo Admin/);

	await page.goto(reviewFor(f));
	await expect(rowFor(page, f)).toHaveCount(0);

	await (
		await openDeclined(page)
	)
		.getByRole('listitem')
		.filter({ hasText: claimOf(f) })
		.getByRole('button', { name: 'Offer again' })
		.click();
	await expect(rowFor(page, f)).toContainText(claimOf(f));
});

test('accepting on the household screen writes the link onto the person', async ({ page }) => {
	const f = family('Wyss', 'Beatrix', 'Reto', 'Vroni');
	await aFamilyNobodyHasAnsweredFor(page, f);
	await checkEveryone(page, f);

	await rowFor(page, f).getByRole('button', { name: 'Accept' }).click();
	await expect(rowFor(page, f)).toHaveCount(0);
	await expect(page.getByTestId('toast-undo')).toBeVisible();

	// Leaving sends it, and on the profile it is an entered link rather than a question.
	await openPerson(page, new RegExp(f.other));
	await expect(page.getByTestId('relationship-list')).toContainText(f.parent);
});

test('asks about a claim once, however many ways the rules reach it', async ({ page }) => {
	// Each claim is reached from both ends and by both rules, yet asked twice in all; counted over this family's rows.
	const f = family('Eggli', 'Ursula', 'Lars', 'Mia');
	const third = `Jonas ${f.surname}`;
	await seedHousehold(
		page,
		[f.one, f.other, f.parent, third],
		[
			{ from: f.one, to: f.other, type: LINK.siblingOf },
			{ from: f.parent, to: f.one, type: LINK.parentOf },
			{ from: f.one, to: third, type: LINK.siblingOf }
		]
	);

	await checkEveryone(page, f);
	const ours = page.getByTestId('kin-suggestion').filter({ hasText: f.parent });
	await expect(ours).toHaveCount(2);
	await expect(ours.filter({ hasText: claimOf(f) })).toHaveCount(1);
	await expect(ours.filter({ hasText: `${f.parent} is a parent of ${third}` })).toHaveCount(1);
});

test('folds a person carrying more claims than a group renders, and names what it holds back', async ({
	page
}) => {
	// Fold 2 (docs/dev/04 ADR-010): seven claims, five shown, the rest counted and linked, none dropped.
	const f = family('Gerber', 'Alois', 'Fabio', 'Selina');
	const parents = ['Alois', 'Brigitte', 'Cornelia', 'Damian', 'Edith', 'Fridolin', 'Gabriela'].map(
		(first) => `${first} ${f.surname}`
	);
	await seedHousehold(
		page,
		[f.one, f.other, ...parents],
		[
			{ from: f.one, to: f.other, type: LINK.siblingOf },
			...parents.map((parent) => ({
				from: parent,
				to: f.one,
				type: LINK.parentOf
			}))
		]
	);

	await page.goto(reviewFor(f));
	const card = page.locator('main section').filter({ hasText: claimOf(f) });
	await expect(card.getByTestId('kin-suggestion')).toHaveCount(CLAIMS_PER_GROUP);

	// The fold's link goes to that person's own review panel.
	const folded = card.getByTestId('kin-folded');
	await expect(folded).toContainText(`${parents.length - CLAIMS_PER_GROUP} more for ${f.other}`);
	await expect(folded.getByRole('link', { name: `Open all ${parents.length}` })).toHaveAttribute(
		'href',
		/\/contacts\/.*\?review/
	);
});

test('keeps the declined log answerable at its own address', async ({ page }) => {
	// Fold 3 (docs/dev/04 ADR-010): past ten answers the log has its own page, where a claim can still be offered again; reached by address.
	const f = family('Zollinger', 'Ottilia', 'Fabio', 'Selina');
	await aFamilyNobodyHasAnsweredFor(page, f);
	await checkEveryone(page, f);
	await rowFor(page, f).getByRole('button', { name: 'Decline' }).click();
	await expect(rowFor(page, f)).toHaveCount(0);

	// Held answers reach the log only once they are sent, and leaving is what sends them.
	await openPerson(page, new RegExp(f.other));
	await page.goto(`${REVIEW}?review&declined`);
	await expect(page.getByRole('heading', { name: 'Declined suggestions' })).toBeVisible();
	// Open on arrival: a page whose whole purpose is the log must not start on a closed drawer.
	await expect(page.getByTestId('kin-declined')).toHaveAttribute('open', '');
	const row = page.getByRole('listitem').filter({ hasText: claimOf(f) });
	await expect(row).toContainText(/declined on .+ by Demo Admin/);

	// The way back is on every row here too, and taking it returns the claim to the open list.
	await row.getByRole('button', { name: 'Offer again' }).click();
	await page.goto(reviewFor(f));
	await expect(rowFor(page, f)).toContainText(claimOf(f));
});

test('answers a claim without moving the page under the reader', async ({ page }) => {
	// An answered row goes at once and the list gives its height back to the scroll offset, so nothing moves under the reader; a small viewport makes room.
	const f = family('Tanner', 'Jolanda', 'Elia', 'Nuria');
	await aFamilyNobodyHasAnsweredFor(page, f);

	await page.setViewportSize({ width: 800, height: 300 });
	await page.goto(reviewFor(f));
	const scrolled = await scrollListToEnd(page);
	// The precondition: a row is 74px, so the list must be scrolled past that for this to mean anything.
	expect(scrolled).toBeGreaterThan(74);

	// Something below the list, whose place is exactly what an answer must not disturb.
	const footer = page.getByText(/People \d+–\d+ of/);
	const before = await viewportTop(footer);

	await rowFor(page, f).getByRole('button', { name: 'Accept' }).click();

	// Gone at once — and held rather than sent, which the toast is the positive sign of.
	await expect(rowFor(page, f)).toHaveCount(0);
	await expect(page.getByTestId('toast-undo')).toContainText(f.parent);
	expect(await viewportTop(footer)).toBe(before);
	// Still the same address, too — no navigation happened at all.
	await expect(page).toHaveURL(new RegExp(`q=${f.surname}`));
});

test('takes an answer back before the window closes, having written nothing', async ({ page }) => {
	const f = family('Bischof', 'Regula', 'Yves', 'Alina');
	await aFamilyNobodyHasAnsweredFor(page, f);
	await checkEveryone(page, f);

	const openBefore = await page.getByText(/\d+ open across/).textContent();
	await rowFor(page, f).getByRole('button', { name: 'Accept' }).click();
	// The count follows the row down at once, rather than stating a number nobody can see.
	await expect(page.getByText(/\d+ open across/)).not.toHaveText(openBefore!);

	await page.getByTestId('toast-undo').getByRole('button', { name: 'Undo' }).click();
	await expect(page.getByTestId('toast-undo')).toHaveCount(0);
	// The row comes back to the open list, which is the whole of what *Undo* promises here.
	await expect(rowFor(page, f)).toContainText(claimOf(f));
	await expect(page.getByText(/\d+ open across/)).toHaveText(openBefore!);

	// A reload proves it: nothing was ever sent, so the claim still stands.
	await page.goto(reviewFor(f));
	await expect(rowFor(page, f)).toContainText(claimOf(f));
});

test('sends an answer left alone when the page is left', async ({ page }) => {
	const f = family('Lauber', 'Cornelia', 'Nico', 'Sarina');
	await aFamilyNobodyHasAnsweredFor(page, f);
	await checkEveryone(page, f);

	await rowFor(page, f).getByRole('button', { name: 'Accept' }).click();
	await expect(page.getByTestId('toast-undo')).toBeVisible();

	// Leaving commits it, so the suite never waits out the window.
	await openPerson(page, new RegExp(f.other));
	await expect(page.getByTestId('toast-undo')).toHaveCount(0);
	await expect(page.getByTestId('relationship-list')).toContainText(f.parent);

	// And it is not a question any more.
	await page.goto(reviewFor(f));
	await expect(rowFor(page, f)).toHaveCount(0);
});

test('says where in the list a page is without letting the household count shrink', async ({
	page
}) => {
	// The header counts the household, the range the page; a search moves only the range. An invariant, as the database is shared.
	const f = family('Hürlimann', 'Verena', 'Andrin', 'Lorena');
	await aFamilyNobodyHasAnsweredFor(page, f);

	const householdTotal = page.getByText(/\d+ open across \d+ (person|people)/);
	await page.goto(`${REVIEW}?review`);
	const wholeHousehold = (await householdTotal.textContent())!;
	const wholeRange = (await page.getByTestId('kin-pager').textContent())!;

	await page.goto(reviewFor(f));
	// Same household, a smaller slice of it: the total has not moved, the range has.
	await expect(householdTotal).toHaveText(wholeHousehold);
	await expect(page.getByTestId('kin-pager')).toContainText('of 1');
	expect(await page.getByTestId('kin-pager').textContent()).not.toBe(wholeRange);
});
