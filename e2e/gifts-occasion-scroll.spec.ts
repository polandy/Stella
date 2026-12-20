import { expect, test, type Locator, type Page } from './test';
import { appReady, signIn } from './app';
import { personIdOf, seedHousehold, type SeedGift } from './seed';

// Picking an occasion chip on a gift low on the person page keeps the page where it is
// (docs/dev/05 §5.9): the chip's hidden radio sits inside its own label, so focusing it on a tap
// scrolls nowhere.

const PHONE = { width: 412, height: 839 } as const;
const DESKTOP = { width: 1280, height: 720 } as const;
/** Enough gifts that the one picked sits well down a long page. */
const GIFTS_ON_THE_PAGE = 14;
/** A year before the e2e server's fixed today (2050), so every seeded gift was given already. */
const GIVEN_IN = 2049;

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

/** Opens the person with `gifts` on the Gifts card. */
async function openPerson(page: Page, name: string, gifts: readonly SeedGift[]): Promise<void> {
	await signIn(page);
	await seedHousehold(page, [name], [], {}, [], [], [], {}, {}, {}, { [name]: gifts });
	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);
}

/** The gift's row on the Gifts card, its title shown or in its open form's heading. */
const rowOf = (page: Page, title: string) => page.locator('#section-gifts li', { hasText: title });

/** Scrolls the chip to the middle of the screen, then taps it; returns where page and row stood. */
async function tapChip(page: Page, row: Locator, chip: Locator) {
	await chip.evaluate((label) => {
		const top = label.getBoundingClientRect().top + window.scrollY;
		window.scrollTo(0, top - window.innerHeight / 2);
	});
	const scrolled = await page.evaluate(() => window.scrollY);
	// The gift sits low on a long page, so the page is scrolled before the tap.
	expect(scrolled).toBeGreaterThan(0);
	const rowTop = (await row.boundingBox())?.y;
	await chip.click();
	return { scrolled, rowTop };
}

test('an occasion picked while marking an idea given keeps the phone page where it is', async ({
	page
}) => {
	await page.setViewportSize(PHONE);
	const letters = runLetters();
	const name = `Ottilie Scroll${letters}`;
	const ideas = Array.from({ length: GIFTS_ON_THE_PAGE }, (_, i) => ({
		title: `Idea ${i + 1} ${letters}`
	}));
	await openPerson(page, name, ideas);

	const title = `Idea ${GIFTS_ON_THE_PAGE - 2} ${letters}`;
	const row = rowOf(page, title);
	await row.getByRole('button', { name: 'Mark as given…' }).click();
	const form = row.getByTestId('mark-given');
	const birthday = form.locator('label', { hasText: 'Birthday' });
	const { scrolled, rowTop } = await tapChip(page, row, birthday);

	await expect(birthday.getByRole('radio')).toBeChecked();
	expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
	expect((await row.boundingBox())?.y).toBe(rowTop);
});

test('an occasion picked while rewriting a given gift keeps the desktop page where it is', async ({
	page
}) => {
	await page.setViewportSize(DESKTOP);
	const letters = runLetters();
	const name = `Gesine Scroll${letters}`;
	const given = Array.from({ length: GIFTS_ON_THE_PAGE }, (_, i) => ({
		title: `Given ${i + 1} ${letters}`,
		givenOn: `${GIVEN_IN}-0${(i % 9) + 1}-10`
	}));
	await openPerson(page, name, given);
	await page
		.locator('#section-gifts')
		.getByRole('tab', { name: /^Given/ })
		.click();

	const title = `Given 1 ${letters}`;
	const row = rowOf(page, title);
	await row.getByRole('button', { name: `Edit “${title}”` }).click();
	const form = row.getByTestId('gift-form');
	const birthday = form.locator('label', { hasText: 'Birthday' });
	const { scrolled, rowTop } = await tapChip(page, row, birthday);

	await expect(birthday.getByRole('radio')).toBeChecked();
	expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
	expect((await row.boundingBox())?.y).toBe(rowTop);
});
