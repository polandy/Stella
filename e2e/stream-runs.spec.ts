import { expect, test, type Page } from './test';
import { DEMO_ADMIN_PASSWORD, DEMO_THIRD_MEMBER_EMAIL } from '../src/lib/server/db/demo-constants';
import { addPerson, appReady, pickPerson } from './app';
import { atPhoneLooks, expectFitsWidth } from './width';

// Home folds a day's runs of record changes (docs/dev/02 §2.22.2); Lukas links nothing elsewhere, so his counts are exact.

const SUBJECT = { first: 'Runa', last: 'Foldinger' };
const FRIENDS = ['Ada', 'Bruno', 'Cleo', 'Dario'];
const OTHER_SIZES = [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
];

test.use({ storageState: { cookies: [], origins: [] } });

async function signInAsLukas(page: Page): Promise<void> {
	await page.goto('/login');
	await page.getByLabel('Email').fill(DEMO_THIRD_MEMBER_EMAIL);
	await page.getByLabel('Password').fill(DEMO_ADMIN_PASSWORD);
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'What happened?' })).toBeVisible();
	await appReady(page);
}

/** How far the shell's scroller stands; the document itself never scrolls. */
const contentTop = (page: Page) =>
	page.evaluate(() => document.getElementById('content')?.scrollTop ?? 0);

/** The run's row in the stream, by what its sentence says. */
const run = (page: Page, sentence: RegExp) =>
	page.getByTestId('stream').locator('article').filter({ hasText: sentence });

test('folds a run into one row, keeps it open across Back, and lists it single under its filter', async ({
	page
}) => {
	await signInAsLukas(page);
	for (const first of FRIENDS) await addPerson(page, first, SUBJECT.last);
	await addPerson(page, SUBJECT.first, SUBJECT.last);

	await page.getByRole('button', { name: 'Add relationship' }).click();
	const form = page
		.locator('#section-relationships form')
		.filter({ has: page.locator('select[name=typeChoice]') });
	await form.locator('select[name=typeChoice]').selectOption({ label: 'Friend of' });
	for (const first of FRIENDS) {
		await pickPerson(form.getByLabel('Person'), `${first} ${SUBJECT.last}`);
	}
	await form.getByRole('button', { name: 'Add 4 links' }).click();
	await expect(page.getByTestId('toast-undo')).toContainText('4 links saved');

	await page.goto('/');
	await appReady(page);
	const links = run(page, /You\s*linked 4 relationships/);
	await expect(links).toHaveCount(1);
	const people = run(page, /You\s*added 5 people/);
	await expect(people).toHaveCount(1);
	await people.getByRole('button', { name: 'Show them' }).click();
	await expect(people.getByRole('listitem')).toHaveCount(5);
	for (const first of [...FRIENDS, SUBJECT.first]) {
		await expect(
			people.getByRole('listitem').filter({ hasText: `${first} ${SUBJECT.last}` })
		).toHaveCount(1);
	}
	await people.getByRole('button', { name: 'Hide' }).click();
	await expect(people.getByRole('listitem')).toHaveCount(0);
	const rows = links.getByRole('listitem');
	await expect(rows).toHaveCount(0);

	const toggle = links.getByRole('button', { name: 'Show them' });
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await toggle.click();
	await expect(rows).toHaveCount(4);
	for (const first of FRIENDS) {
		await expect(rows.filter({ hasText: `${first} ${SUBJECT.last}` })).toHaveCount(1);
	}
	const hide = links.getByRole('button', { name: 'Hide' });
	await expect(hide).toHaveAttribute('aria-expanded', 'true');

	await atPhoneLooks(page, async () => {
		await expect(rows).toHaveCount(4);
		await expectFitsWidth(page);
	});
	for (const size of OTHER_SIZES) {
		await page.setViewportSize(size);
		await expectFitsWidth(page);
	}

	// Wide, so the rail's late memories stand beside the stream; short, so the page is scrolled.
	await page.setViewportSize({ width: 1194, height: 400 });
	const link = rows.getByRole('link', { name: `Ada ${SUBJECT.last}` });
	await link.evaluate((el) => el.scrollIntoView({ block: 'center' }));
	const scrolled = await contentTop(page);
	expect(scrolled).toBeGreaterThan(0);
	await link.click();
	await expect(page).toHaveURL(/\/contacts\//);
	await appReady(page);

	await page.goBack();
	await expect(rows).toHaveCount(4);
	await expect(hide).toHaveAttribute('aria-expanded', 'true');
	await expect.poll(() => contentTop(page)).toBe(scrolled);

	await hide.click();
	await expect(rows).toHaveCount(0);

	await toggle.click();
	await expect(rows).toHaveCount(4);
	await page.reload();
	await appReady(page);
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await expect(rows).toHaveCount(0);

	await page.goto('/?kind=person');
	const added = page.getByTestId('stream').locator('article');
	await expect(added.filter({ hasText: SUBJECT.last })).toHaveCount(5);
	await expect(added.filter({ hasText: 'added 5 people' })).toHaveCount(0);

	await page.goto('/?kind=relationship');
	const single = page.getByTestId('stream').locator('article');
	for (const first of FRIENDS) {
		await expect(
			single.filter({ hasText: 'You' }).filter({ hasText: `${first} ${SUBJECT.last}` })
		).toHaveCount(1);
	}
	await expect(single.filter({ hasText: 'linked 4 relationships' })).toHaveCount(0);
});
