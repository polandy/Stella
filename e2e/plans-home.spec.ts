import { expect, FIXED_NOW, test, type Page } from './test';
import { appReady, isoDaysAfter, serverToday, signIn, openEverythingAhead } from './app';
import { personIdOf, seedHousehold } from './seed';
import { UNDO_WINDOW_MS } from '../src/lib/undo/pending-removals';
import { DEMO_ADMIN_PASSWORD, DEMO_MEMBER_EMAIL } from '../src/lib/server/db/demo-constants';

test.use({ shiftedDate: false });

// Outing ideas on Home (docs/dev/02 §2.27.7); the page clock is the test's, days the server's, every person the run's own and their ideas the soonest.

/** Six letters no other attempt shares. */
function runLetters(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
		String.fromCharCode(97 + (byte % 26))
	).join('');
}

const comingUp = (page: Page) => page.getByTestId('coming-up');
const row = (page: Page, text: string) => comingUp(page).locator('li', { hasText: text });
const ask = (page: Page, title: string) =>
	comingUp(page).getByRole('group', { name: `Did “${title}” happen?` });

type IdeaKey =
	'secret' | 'concert' | 'cinema' | 'fourth' | 'zoo' | 'lake' | 'walk' | 'swim' | 'run' | 'old';

/** Seeds Mia, whose birthday is today, and her ideas (all, or those of `only`); gives back the titles and her name. */
async function seedMia(page: Page, only?: readonly IdeaKey[]) {
	const today = await serverToday(page);
	const letters = runLetters();
	const name = `Mia Ausflug${letters}`;
	const titles: Record<IdeaKey, string> = {
		secret: `Secret ${letters}`,
		concert: `Concert ${letters}`,
		cinema: `Cinema ${letters}`,
		fourth: `Fourth ${letters}`,
		zoo: `Zoo ${letters}`,
		lake: `Lake ${letters}`,
		walk: `Walk ${letters}`,
		swim: `Swim ${letters}`,
		run: `Run ${letters}`,
		old: `Old ${letters}`
	};
	const on = (days: number) => ({ kind: 'on_date' as const, on: isoDaysAfter(today, days) });
	const ideas = {
		// This month sorts at its first day, ahead of every idea of the suite.
		secret: {
			title: titles.secret,
			when: { kind: 'in_month' as const, on: today.slice(0, 7) },
			visibility: 'private' as const
		},
		concert: { title: titles.concert, when: on(1) },
		cinema: { title: titles.cinema, when: on(3) },
		fourth: { title: titles.fourth, when: on(4) },
		zoo: { title: titles.zoo, when: on(2), bookedAt: `${today}T08:00:00Z` },
		lake: { title: titles.lake },
		walk: { title: titles.walk, when: on(-2) },
		swim: { title: titles.swim, when: on(-3) },
		run: { title: titles.run, when: on(-4) },
		old: { title: titles.old, when: on(-10) }
	};
	await seedHousehold(
		page,
		[name],
		[],
		{},
		[],
		[],
		[],
		{ [name]: `${Number(today.slice(0, 4)) - 7}${today.slice(4)}` },
		{},
		{},
		{},
		{ [name]: only ? only.map((key) => ideas[key]) : Object.values(ideas) }
	);
	return { today, name, titles };
}

test('the dated ideas join Coming up, and a passed one asks until answered', async ({
	page
}, testInfo) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const { today, name, titles } = await seedMia(page);
	await page.goto('/');
	await openEverythingAhead(page);

	// The three passed within the week ask first, the longest gone on top; the old one does not.
	for (const title of [titles.run, titles.swim, titles.walk])
		await expect(ask(page, title)).toContainText('Done? Still on?');
	await expect(comingUp(page)).not.toContainText(titles.old);
	const order = await comingUp(page)
		.locator('li')
		.evaluateAll((items) => items.map((item) => item.textContent ?? ''));
	const at = (text: string) => order.findIndex((item) => item.includes(text));
	expect(at(titles.run)).toBeLessThan(at(titles.swim));
	expect(at(titles.swim)).toBeLessThan(at(titles.walk));

	// Then by day: this month's idea, Mia's birthday, tomorrow's concert, the cinema in three days.
	const birthday = order.findIndex((item) => item.includes(name) && item.includes('turns 7'));
	expect(at(titles.walk)).toBeLessThan(at(titles.secret));
	if (today.endsWith('-01')) expect(birthday).toBeLessThan(at(titles.secret));
	else expect(at(titles.secret)).toBeLessThan(birthday);
	expect(at(titles.walk)).toBeLessThan(birthday);
	expect(birthday).toBeLessThan(at(titles.concert));
	expect(at(titles.concert)).toBeLessThan(at(titles.cinema));
	// Three dated ideas, however many there are; the booked zoo is on Mia's line instead.
	await expect(comingUp(page)).not.toContainText(titles.fourth);
	await expect(row(page, titles.concert)).toContainText(`Outing with ${name}`);
	await expect(row(page, titles.concert).getByTestId('coming-up-plan-when')).toHaveText('tomorrow');
	const mia = comingUp(page).locator('li', { hasText: 'turns 7' }).filter({ hasText: name });
	await expect(mia.getByTestId('coming-up-booked')).toHaveText(`booked: ${titles.zoo}`);
	await expect(mia.getByTestId('coming-up-plan-ideas')).toHaveText('1 idea together');
	await expect(comingUp(page)).not.toContainText(titles.lake);
	await expect(row(page, titles.run).getByTestId('coming-up-plan-when')).toHaveText(/ · passed$/);
	// The rail scrolls within the page, so a tall window shows all of it.
	await page.setViewportSize({ width: 1280, height: 2000 });
	await comingUp(page).screenshot({ path: testInfo.outputPath('coming-up.png') });

	// Next year: it stops asking, and a year ahead it is no row of the three.
	await ask(page, titles.walk).getByRole('button', { name: 'Next year' }).click();
	await expect(ask(page, titles.walk)).toHaveCount(0);
	await expect(comingUp(page)).not.toContainText(titles.walk);

	// Kept without a date: it stops asking, and counts on Mia's line.
	await ask(page, titles.swim).getByRole('button', { name: 'Keep without a date' }).click();
	await expect(ask(page, titles.swim)).toHaveCount(0);
	await expect(mia.getByTestId('coming-up-plan-ideas')).toHaveText('2 ideas together');

	// Done: the toast says so, and the question goes.
	await ask(page, titles.run).getByTestId('plan-done').click();
	await expect(
		page.getByTestId('toast-undo').filter({ hasText: `Done: ${titles.run}` })
	).toBeVisible();
	await expect(ask(page, titles.run)).toHaveCount(0);

	// The card has the answers: one done, the others still ideas.
	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);
	const card = page.locator('#section-plans');
	await expect(card.getByRole('tab', { name: /Done/ })).toHaveText('Done · 1');
});

test('a passed idea deleted from Home is gone once the undo window closes', async ({ page }) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	const { titles } = await seedMia(page);
	await page.goto('/');
	await openEverythingAhead(page);

	await ask(page, titles.swim).getByRole('button', { name: 'Delete' }).click();
	await expect(page.getByTestId('toast-undo').filter({ hasText: 'Idea removed' })).toBeVisible();
	await expect(comingUp(page)).not.toContainText(titles.swim);
	await page.clock.runFor(UNDO_WINDOW_MS + 1000);
	await expect(page.getByTestId('toast-undo')).toHaveCount(0);
	await page.reload();
	await openEverythingAhead(page);
	await expect(comingUp(page)).not.toContainText(titles.swim);
	// The others answered too, so no later case finds them asking.
	for (const title of [titles.walk, titles.run])
		await ask(page, title).getByRole('button', { name: 'Keep without a date' }).click();
	await expect(ask(page, titles.run)).toHaveCount(0);
});

/** Leaves the stream's older pages unanswered: each brings Home's rows afresh, and a stale question would go before it is pressed. */
const holdOlderPages = (page: Page) =>
	page.route(
		(url) => url.pathname === '/__data.json' && url.searchParams.has('pages'),
		() => {}
	);

const MOVED_TEXT = 'This idea is on another day now, so nothing was changed.';

test('a stale Done or Delete from Home leaves an outing moved meanwhile alone', async ({
	page,
	context
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	await holdOlderPages(page);
	// Only the passed ones: a dated idea ahead would take one of Coming up's three places from a later case.
	const { name, titles } = await seedMia(page, ['walk', 'swim', 'run']);
	await page.goto('/');
	await openEverythingAhead(page);
	await expect(ask(page, titles.walk)).toBeVisible();
	await expect(ask(page, titles.swim)).toBeVisible();

	// A second Home moves both a year ahead while the first still asks.
	const other = await context.newPage();
	await other.clock.install({ time: new Date(FIXED_NOW) });
	await other.goto('/');
	await openEverythingAhead(other);
	for (const title of [titles.walk, titles.swim]) {
		await ask(other, title).getByRole('button', { name: 'Next year' }).click();
		await expect(ask(other, title)).toHaveCount(0);
	}

	// Delete is only held for the undo window, so it goes first.
	await ask(page, titles.swim).getByRole('button', { name: 'Delete' }).click();
	await ask(page, titles.walk).getByTestId('plan-done').click();
	// The refusal is told on the rail and in a notice, and no toast claims the outing was ticked.
	await expect(comingUp(page).getByRole('alert').filter({ hasText: MOVED_TEXT })).toBeVisible();
	await expect(page.getByTestId('toast-notice').filter({ hasText: MOVED_TEXT })).toHaveCount(1);
	await expect(
		page.getByTestId('toast-undo').filter({ hasText: `Done: ${titles.walk}` })
	).toHaveCount(0);
	const removed = page.waitForResponse(
		(response) => response.request().method() === 'POST' && response.url().includes('removePlan')
	);
	// A toast holds its window while pointed at or focused.
	await page.mouse.move(0, 0);
	await page.evaluate(() => {
		if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
	});
	await page.clock.runFor(UNDO_WINDOW_MS + 1000);
	await removed;
	// The refused Delete says why, not "could not remove", and Home reloads so the stale question goes.
	// Done's notice has run out by now, so the one left is Delete's.
	await expect(page.getByTestId('toast-notice').filter({ hasText: MOVED_TEXT })).toHaveCount(1);
	await expect(ask(page, titles.swim)).toHaveCount(0);
	await expect(ask(page, titles.walk)).toHaveCount(0);
	await page.clock.resume();

	// Neither was ticked or removed: a year ahead, the card folds both away, nothing done.
	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);
	const card = page.locator('#section-plans');
	const fold = card.getByTestId('plan-later');
	await expect(fold).toBeVisible();
	await fold.click();
	const waiting = card.getByTestId('plan-waiting');
	await expect(waiting).toContainText(titles.walk);
	await expect(waiting).toContainText(titles.swim);
	await expect(card.getByRole('tab', { name: /Done · [1-9]/ })).toHaveCount(0);

	// The third one answered, so no later case finds it asking.
	await page.goto('/');
	await openEverythingAhead(page);
	await ask(page, titles.run).getByRole('button', { name: 'Keep without a date' }).click();
	await expect(ask(page, titles.run)).toHaveCount(0);
});

test('a stale Done from the only question says why after Home reloads', async ({
	page,
	context
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	await holdOlderPages(page);
	const { titles } = await seedMia(page, ['walk']);
	await page.goto('/');
	await openEverythingAhead(page);
	await expect(ask(page, titles.walk)).toBeVisible();

	const other = await context.newPage();
	await other.clock.install({ time: new Date(FIXED_NOW) });
	await other.goto('/');
	await openEverythingAhead(other);
	await ask(other, titles.walk).getByRole('button', { name: 'Next year' }).click();
	await expect(ask(other, titles.walk)).toHaveCount(0);

	await ask(page, titles.walk).getByTestId('plan-done').click();
	// Nothing else is ahead, so the reload unmounts the rail: only the toast still says why.
	await expect(page.getByTestId('toast-notice').filter({ hasText: MOVED_TEXT })).toBeVisible();
	await expect(ask(page, titles.walk)).toHaveCount(0);
});

test('a stale Delete from the question leaves an idea ticked done meanwhile on its card', async ({
	page,
	context
}) => {
	await page.clock.install({ time: new Date(FIXED_NOW) });
	await signIn(page);
	await holdOlderPages(page);
	// One passed idea only, so no later case finds another row among its three.
	const { name, titles } = await seedMia(page, ['walk']);
	await page.goto('/');
	await openEverythingAhead(page);
	await expect(ask(page, titles.walk)).toBeVisible();

	const other = await context.newPage();
	await other.goto('/');
	await openEverythingAhead(other);
	await ask(other, titles.walk).getByTestId('plan-done').click();
	await expect(ask(other, titles.walk)).toHaveCount(0);
	await other.close();

	await ask(page, titles.walk).getByRole('button', { name: 'Delete' }).click();
	const answered = page.waitForResponse((response) => response.url().includes('removePlan'));
	await page.clock.runFor(UNDO_WINDOW_MS + 1000);
	expect((await answered).ok()).toBe(true);

	await page.goto(`/contacts/${personIdOf(name)}`);
	await appReady(page);
	const card = page.locator('#section-plans');
	await card.getByRole('tab', { name: /Done/ }).click();
	await expect(card).toContainText(titles.walk);
});

test('the other member sees the shared ideas on Home, never a private one', async ({
	page,
	browser
}) => {
	await signIn(page);
	const { titles } = await seedMia(page);
	const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
	const nina = await context.newPage();
	await nina.clock.install({ time: new Date(FIXED_NOW) });
	await nina.goto('/login');
	await nina.getByLabel('Email').fill(DEMO_MEMBER_EMAIL);
	await nina.getByLabel('Password').fill(DEMO_ADMIN_PASSWORD);
	await nina.getByRole('button', { name: 'Sign in', exact: true }).click();
	await openEverythingAhead(nina);

	await expect(row(nina, titles.concert)).toContainText('Outing with');
	await expect(ask(nina, titles.walk)).toBeVisible();
	await expect(comingUp(nina)).not.toContainText(titles.secret);
	// Answered here, so no later case finds them asking.
	for (const title of [titles.walk, titles.swim, titles.run])
		await ask(nina, title).getByRole('button', { name: 'Keep without a date' }).click();
	// The seeded outing is shared and keeps asking; only this run's own ideas must be gone.
	for (const title of [titles.walk, titles.swim, titles.run])
		await expect(
			comingUp(nina).locator('li', { hasText: title }).getByTestId('plan-ask')
		).toHaveCount(0);
	await context.close();
});
