import { expect, test, type Locator, type Page } from './test';
import {
	editPeople,
	fillDate,
	openPerson,
	pickPerson,
	recordDeath,
	signIn,
	unfoldPeople
} from './app';
import { LINK, seedHousehold } from './seed';
import { atPhoneLooks, expectFitsWidth } from './width';

// What a relationship carries and taking one back (docs/dev/02 §2.4), on unlinked Bettina Roth; each case enters its own link and the Brunners are put back.

async function openPeopleTab(page: Page, name: RegExp): Promise<void> {
	await openPerson(page, name);
}

/** The first list only: derived relatives below are rows too, but not editable. */
const enteredRow = (page: Page, otherName: string) =>
	page.getByTestId('relationship-list').locator('li').filter({ hasText: otherName });

/** Fills the *Add relationship* form and submits it. */
async function addLink(
	page: Page,
	fields: { type: string; person: string; how?: string; since?: string; status?: string }
): Promise<void> {
	await page.getByRole('button', { name: 'Add relationship' }).click();
	const form = page.locator('form[action="?/addRelationship"]');
	await form.locator('select[name=typeChoice]').selectOption({ label: fields.type });
	await pickPerson(form.getByLabel('Person'), fields.person);
	if (fields.how) await form.locator('input[name=description]').fill(fields.how);
	if (fields.since) await fillDate(form, 'Since', fields.since);
	if (fields.status) await form.locator('select[name=status]').selectOption(fields.status);
	await form.getByRole('button', { name: 'Add', exact: true }).click();
}

const HOW = 'met on the Gurten in a downpour';

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('enters a link with how they connect, since when, and whether it still holds', async ({
	page
}) => {
	await openPeopleTab(page, /Bettina Roth/);
	await addLink(page, {
		type: 'Knows',
		person: 'Heidi Lehmann',
		how: HOW,
		since: '2019-06-01',
		status: 'former'
	});

	const row = enteredRow(page, 'Heidi Lehmann');
	await expect(row).toContainText(HOW);
	await expect(row).toContainText('since 1 June 2019');
	await expect(row).toContainText('former');

	// It was stored, not just shown: it survives a reload.
	await page.reload();
	await expect(enteredRow(page, 'Heidi Lehmann')).toContainText('since 1 June 2019');
});

// No unset status (docs/dev/02 §2.4): the picker once stood on "Not said"; storage is the unit tests', the options are asserted here. Corinne is this case's own.
test('offers only the two answers a link can hold, and stands on current', async ({ page }) => {
	await openPeopleTab(page, /Bettina Roth/);
	await page.getByRole('button', { name: 'Add relationship' }).click();

	const form = page.locator('form[action="?/addRelationship"]');
	const addStatus = form.locator('select[name=status]');
	await expect(addStatus.locator('option')).toHaveText(['current', 'former']);
	await expect(addStatus.locator('option:checked')).toHaveText('current');

	// Entered without the status being touched at all — the path that used to store nothing.
	await form.locator('select[name=typeChoice]').selectOption({ label: 'Knows' });
	await pickPerson(form.getByLabel('Person'), 'Corinne Keller');
	await form.getByRole('button', { name: 'Add', exact: true }).click();

	const row = enteredRow(page, 'Corinne Keller');
	await expect(row).toContainText('Acquainted');
	// A current link wears no chip; the *former* one in the case above proves the chip shows.
	await expect(row).not.toContainText('former');

	// It survives a reload, and the row's own editor stands on the answer it holds.
	await page.reload();
	await editPeople(page);
	await enteredRow(page, 'Corinne Keller').getByRole('button', { name: 'Edit' }).click();
	const editStatus = page.locator('form[action="?/editRelationship"] select[name=status]');
	await expect(editStatus.locator('option')).toHaveText(['current', 'former']);
	await expect(editStatus.locator('option:checked')).toHaveText('current');
});

test('enters a link from the other side: "child of" needs no detour via the other profile', async ({
	page
}) => {
	await openPeopleTab(page, /Bettina Roth/);
	// The reverse side of an asymmetric type is offered (docs/dev/02 §2.4).
	await addLink(page, { type: 'Child of', person: 'Kurt Lehmann' });
	await expect(enteredRow(page, 'Kurt Lehmann')).toContainText('Father');

	// One canonical row, not a second kind of link: from Kurt it reads as the forward side.
	await openPeopleTab(page, /Kurt Lehmann/);
	await expect(enteredRow(page, 'Bettina Roth')).toContainText('Daughter');
});

// The contradiction guard (docs/dev/02 §2.4), on Nicole Frei and Heidi Lehmann, unlinked elsewhere.
test('refuses a generation claimed in both directions, and writes nothing', async ({ page }) => {
	await openPeopleTab(page, /Nicole Frei/);
	await addLink(page, { type: 'Parent of', person: 'Heidi Lehmann' });
	await expect(enteredRow(page, 'Heidi Lehmann')).toContainText('Daughter');

	// Nobody is their own parent's parent, so this is refused with the reason.
	await addLink(page, { type: 'Child of', person: 'Heidi Lehmann' });
	await expect(page.locator('#section-relationships')).toContainText(
		'already linked the other way round'
	);

	// The reload proves the server wrote nothing.
	await page.reload();
	await expect(enteredRow(page, 'Heidi Lehmann')).toHaveCount(1);
	await expect(enteredRow(page, 'Heidi Lehmann')).toContainText('Daughter');
	await expect(enteredRow(page, 'Heidi Lehmann')).not.toContainText('Mother');
});

test('corrects the specifics from the row, the type picker preset to the link', async ({
	page
}) => {
	await openPeopleTab(page, /Bettina Roth/);
	await addLink(page, {
		type: 'Knows',
		person: 'Jan Steiner',
		how: HOW,
		since: '2019-06-01',
		status: 'former'
	});

	const row = enteredRow(page, 'Jan Steiner');
	await editPeople(page);
	await row.getByRole('button', { name: 'Edit' }).click();

	const editor = page.locator('form[action="?/editRelationship"]');
	// The type is on offer again, preset to what the link says today (docs/dev/02 §2.4).
	await expect(editor.locator('select[name=typeChoice]')).toHaveValue(/./);
	await expect(editor.locator('select[name=typeChoice] option:checked')).toHaveText('Knows');
	await expect(editor.locator('input[name=description]')).toHaveValue(HOW);

	await editor.locator('input[name=description]').fill('walked the Gurten every spring');
	await editor.locator('select[name=status]').selectOption('current');
	await editor.getByRole('button', { name: 'Save' }).click();

	await expect(row).toContainText('walked the Gurten every spring');
	await expect(row).not.toContainText('former');
	await expect(row).toContainText('since 1 June 2019'); // untouched by the edit
});

test('takes a link back with Undo, and the worked-out name returns with it', async ({ page }) => {
	// Nadia is Hans's son's partner: nobody entered that, Stella works it out.
	await openPeopleTab(page, /Hans Brunner/);
	// The worked-out relatives wait behind the fold of a card with this many people.
	await unfoldPeople(page);
	await expect(page.getByTestId('derived-kin')).toContainText('Nadia Brunner-Rossi');

	// An entered link keeps the household's own wording, so the derived one steps aside.
	await addLink(page, { type: 'Knows', person: 'Nadia Brunner-Rossi' });
	await expect(page.getByTestId('derived-kin')).not.toContainText('Nadia Brunner-Rossi');

	await editPeople(page);
	await enteredRow(page, 'Nadia Brunner-Rossi')
		.getByRole('button', { name: 'Remove the link to Nadia Brunner-Rossi' })
		.click();

	// Gone from the list at once, and nothing has reached the server yet.
	const toast = page.getByTestId('toast-undo');
	await expect(toast).toContainText('Relationship removed');
	await toast.getByRole('button', { name: 'Undo' }).click();
	await page.reload();
	// Hans has more links than a folded card shows, and the one added last is listed last.
	await unfoldPeople(page);
	await expect(enteredRow(page, 'Nadia Brunner-Rossi')).toHaveCount(1);

	// Remove it for real: leaving the page sends it, and the worked-out name is back.
	await editPeople(page);
	await enteredRow(page, 'Nadia Brunner-Rossi')
		.getByRole('button', { name: 'Remove the link to Nadia Brunner-Rossi' })
		.click();
	await expect(page.getByTestId('toast-undo')).toBeVisible();
	await openPeopleTab(page, /Hans Brunner/);
	// The worked-out relatives wait behind the fold of a card with this many people.
	await unfoldPeople(page);
	await expect(page.getByTestId('derived-kin')).toContainText('Nadia Brunner-Rossi');
	await expect(page.getByTestId('relationship-list')).not.toContainText('Nadia Brunner-Rossi');
});

// Changing a link's type (docs/dev/02 §2.4).

/** Opens one row's editor and hands back the form inside it. */
async function openEditor(page: Page, row: Locator): Promise<Locator> {
	await editPeople(page);
	await row.getByRole('button', { name: 'Edit' }).click();
	return page.locator('form[action="?/editRelationship"]');
}

/** What the type picker in a row's editor stands on. */
const presetType = (editor: Locator) => editor.locator('select[name=typeChoice] option:checked');

test('changes the type from the row, keeping what the link said', async ({ page }) => {
	await openPeopleTab(page, /Bettina Roth/);
	await addLink(page, {
		type: 'Partner of',
		person: 'Reto Hofer',
		how: HOW,
		since: '2011-08-20',
		status: 'current'
	});

	const editor = await openEditor(page, enteredRow(page, 'Reto Hofer'));
	await expect(presetType(editor)).toHaveText('Partner of');
	await editor.locator('select[name=typeChoice]').selectOption({ label: 'Spouse of' });
	await editor.getByRole('button', { name: 'Save' }).click();

	// The tie changed name; what was written about it did not.
	const row = enteredRow(page, 'Reto Hofer');
	await expect(row).toContainText('Husband');
	await expect(row).toContainText(HOW);
	await expect(row).toContainText('since 20 August 2011');

	// Stored, not just shown.
	await page.reload();
	await expect(enteredRow(page, 'Reto Hofer')).toContainText('Husband');

	// A symmetric type reads reversed on its second endpoint; the picker must stand on it there too, or a save would retype the link.
	await openPeopleTab(page, /Reto Hofer/);
	await expect(enteredRow(page, 'Bettina Roth')).toContainText('Wife');
	await expect(presetType(await openEditor(page, enteredRow(page, 'Bettina Roth')))).toHaveText(
		'Spouse of'
	);
});

test('turns a generation round from the row, rather than refusing it as its own contradiction', async ({
	page
}) => {
	// Unlinked elsewhere, so the generation entered here, wrong way round, is the only one.
	await openPeopleTab(page, /Nicole Frei/);
	await addLink(page, { type: 'Child of', person: 'Bettina Roth' });

	const editor = await openEditor(page, enteredRow(page, 'Bettina Roth'));
	await expect(presetType(editor)).toHaveText('Child of');
	await editor.locator('select[name=typeChoice]').selectOption({ label: 'Parent of' });
	await editor.getByRole('button', { name: 'Save' }).click();

	// The two-way guard leaves the link itself out, so the row turns round.
	await expect(page.locator('#section-relationships')).not.toContainText(
		'already linked the other way round'
	);
	await expect(enteredRow(page, 'Bettina Roth')).toContainText('Daughter');

	// One row, moved — not a second one: from Bettina it now reads as the other side.
	await openPeopleTab(page, /Bettina Roth/);
	await expect(enteredRow(page, 'Nicole Frei')).toHaveCount(1);
	await expect(enteredRow(page, 'Nicole Frei')).toContainText('Mother');
});

test('refuses a type that would duplicate a link already there, and writes nothing', async ({
	page
}) => {
	// Both links are entered by this case.
	await openPeopleTab(page, /Nicole Frei/);
	await addLink(page, { type: 'Knows', person: 'Jan Steiner' });
	await addLink(page, { type: 'Neighbor of', person: 'Jan Steiner', how: 'two floors up' });

	// Two rows now name Jan; the one being retyped is the neighbour link.
	const neighbourRow = enteredRow(page, 'Jan Steiner').filter({ hasText: 'Neighbor' });
	const editor = await openEditor(page, neighbourRow);
	await editor.locator('select[name=typeChoice]').selectOption({ label: 'Knows' });
	await editor.getByRole('button', { name: 'Save' }).click();
	await expect(page.locator('#section-relationships')).toContainText(
		'That relationship already exists.'
	);

	// The reload proves the server wrote nothing.
	await page.reload();
	const rows = enteredRow(page, 'Jan Steiner');
	await expect(rows).toHaveCount(2);
	await expect(rows.filter({ hasText: 'Neighbor' })).toContainText('two floors up');
	await expect(rows.filter({ hasText: 'Acquainted' })).toHaveCount(1);
});

// A partnership a death ended (docs/dev/concepts/person-death.md); the Vonmoos are only here.

const WIDTHS = [
	{ width: 360, height: 800 },
	{ width: 390, height: 844 },
	{ width: 1194, height: 834 }
];

/** Where the tiles of the entered people stand and how tall they are, at every phone look. */
async function tileBoxes(page: Page, photograph?: (scheme: string) => Promise<void>) {
	const boxes: string[] = [];
	await atPhoneLooks(page, async ({ width, scheme }) => {
		const list = page.getByTestId('relationship-list');
		await expect(list).toBeVisible();
		const top = (await list.boundingBox())!.y;
		for (const tile of await list.locator('li > a').all()) {
			const box = (await tile.boundingBox())!;
			boxes.push([width, scheme, box.x, box.y - top, box.width, box.height].join(' '));
		}
		if (width === 412) await photograph?.(scheme);
	});
	return boxes;
}

test('a marriage reads as widowed after a death, in the same place, and lets a new partner in', async ({
	page
}, testInfo) => {
	const [anna, karl, jonas] = ['Annetta Vonmoos', 'Karl Vonmoos', 'Jonas Vonmoos'];
	await seedHousehold(
		page,
		[anna, karl, jonas, 'Lea Vonmoos'],
		[
			{ from: anna, to: karl, type: LINK.spouseOf, since: '1988-06-12' },
			{ from: anna, to: 'Lea Vonmoos', type: LINK.parentOf }
		],
		{ [anna]: 'female', [karl]: 'male', [jonas]: 'male' }
	);
	const typeSelect = page.locator('form[action="?/addRelationship"] select[name=typeChoice]');
	const askForJonas = async () => {
		await page.getByRole('button', { name: 'Add relationship' }).click();
		const form = page.locator('form[action="?/addRelationship"]');
		await pickPerson(form.getByLabel('Person'), jonas);
	};
	const partnerOf = page.locator('option').filter({ hasText: /^\s*Partner of\s*$/ });
	const partnerOption = typeSelect.locator(partnerOf);

	await openPeopleTab(page, /Annetta Vonmoos/);
	await expect(enteredRow(page, karl)).toContainText('Husband · since 12 June 1988');
	const before = await tileBoxes(page);
	await askForJonas();
	await expect(partnerOption).toBeDisabled();
	await expect(typeSelect.locator('optgroup').filter({ has: partnerOf })).toHaveAttribute(
		'label',
		new RegExp(`${anna} is already with ${karl}`)
	);

	await openPeopleTab(page, /Karl Vonmoos/);
	await recordDeath(page, '2021-03-03');
	await expect(enteredRow(page, anna)).toContainText('Wife · widowed · 1988–2021');

	await openPeopleTab(page, /Annetta Vonmoos/);
	await expect(enteredRow(page, karl)).toContainText('Husband · widowed · 1988–2021');
	const card = page.locator('#section-relationships');
	const after = await tileBoxes(page, async (scheme) => {
		await enteredRow(page, karl).scrollIntoViewIfNeeded();
		await page.screenshot({ path: testInfo.outputPath(`widowed-${scheme}.png`) });
	});
	expect(before).toHaveLength(8);
	expect(after).toEqual(before);
	for (const viewport of WIDTHS) {
		await page.setViewportSize(viewport);
		await expectFitsWidth(page);
	}

	await askForJonas();
	await expect(partnerOption).toBeEnabled();
	await typeSelect.selectOption({ label: 'Partner of' });
	await page
		.locator('form[action="?/addRelationship"]')
		.getByRole('button', { name: 'Add', exact: true })
		.click();
	await expect(enteredRow(page, jonas)).toContainText('Partner');
	// The new partner first, the late husband right after, the daughter behind them.
	await expect(page.getByTestId('relationship-list').locator('li > a')).toHaveText([
		new RegExp(jonas),
		new RegExp(karl),
		/Lea Vonmoos/
	]);
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expect(enteredRow(page, jonas)).toBeVisible();
		if (width === 412)
			await card.screenshot({ path: testInfo.outputPath(`new-partner-${scheme}.png`) });
	});

	// Correcting the late husband's row beside the new partner is no second partnership.
	await page.reload();
	await expect(enteredRow(page, jonas)).toBeVisible();
	const editor = await openEditor(page, enteredRow(page, karl));
	const status = editor.locator('select[name=status]');
	await expect(status.locator('option')).toHaveText(['widowed', 'former']);
	await expect(status.locator('option:checked')).toHaveText('widowed');
	const until = editor.getByRole('group', { name: 'Until' });
	await expect(until).toHaveCount(0);
	await atPhoneLooks(page, async ({ width, scheme }) => {
		await expect(status).toBeVisible();
		if (width === 412)
			await editor.screenshot({ path: testInfo.outputPath(`edit-widowed-${scheme}.png`) });
	});
	for (const viewport of WIDTHS) {
		await page.setViewportSize(viewport);
		await expectFitsWidth(page);
	}
	const place = await status.boundingBox();
	await status.selectOption('former');
	await expect(until).toBeVisible();
	const moved = await status.boundingBox();
	expect([moved?.x, moved?.width]).toEqual([place?.x, place?.width]);
	await status.selectOption('current');
	await expect(until).toHaveCount(0);
	await editor.locator('input[name=description]').fill(HOW);
	await editor.getByRole('button', { name: 'Save' }).click();
	await expect(enteredRow(page, karl)).toContainText(`Husband · widowed · ${HOW} · 1988–2021`);
});

test('a death without a day leaves the span open', async ({ page }) => {
	const [anna, karl] = ['Bigna Caflisch', 'Reto Caflisch'];
	await seedHousehold(
		page,
		[anna, karl],
		[{ from: anna, to: karl, type: LINK.partnerOf, since: '1988-06-12' }],
		{ [karl]: 'male' }
	);
	await openPeopleTab(page, /Reto Caflisch/);
	await recordDeath(page);
	await openPeopleTab(page, /Bigna Caflisch/);
	await expect(enteredRow(page, karl)).toContainText('Partner · widowed · 1988–†');
});

test('correcting a widowed tie keeps the until day its form does not show', async ({ page }) => {
	const [ursina, gian, madlaina, not] = [
		'Ursina Camenisch',
		'Gian Camenisch',
		'Madlaina Derungs',
		'Not Derungs'
	];
	const died = '2021-03-03';
	const planned = '2099-05-05';
	await seedHousehold(
		page,
		[ursina, gian, madlaina, not],
		[
			// Marked former on the day of death, by hand, before Stella knew widowed.
			{
				from: ursina,
				to: gian,
				type: LINK.spouseOf,
				since: '1988-06-12',
				until: died,
				status: 'former'
			},
			{ from: madlaina, to: not, type: LINK.partnerOf, since: '1988-06-12', until: planned }
		],
		{ [gian]: 'male', [not]: 'male' }
	);
	for (const { survivor, late, reads, other, until } of [
		{
			survivor: ursina,
			late: gian,
			reads: 'Husband · widowed',
			other: 'current',
			until: died
		},
		{
			survivor: madlaina,
			late: not,
			reads: 'Partner · widowed',
			other: 'former',
			until: planned
		}
	]) {
		await openPeopleTab(page, new RegExp(late));
		await recordDeath(page, died);
		await openPeopleTab(page, new RegExp(survivor));
		const row = enteredRow(page, late);
		await expect(row).toContainText(`${reads} · 1988–2021`);

		const editor = await openEditor(page, row);
		const untilField = editor.getByRole('group', { name: 'Until' });
		await expect(editor.locator('select[name=status] option:checked')).toHaveText('widowed');
		await expect(untilField).toHaveCount(0);
		await editor.locator('input[name=description]').fill(HOW);
		await editor.getByRole('button', { name: 'Save' }).click();
		await expect(row).toContainText(`${reads} · ${HOW} · 1988–2021`);

		// Another status shows the field, and with it the day as it was stored.
		await page.reload();
		const reopened = await openEditor(page, enteredRow(page, late));
		await reopened.locator('select[name=status]').selectOption(other);
		await expect(
			reopened.getByRole('group', { name: 'Until' }).locator('input[type="hidden"]')
		).toHaveValue(until);
	}
});
