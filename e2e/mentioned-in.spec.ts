import { expect, FIXED_NOW, test, type Page } from './test';
import { appReady, openPerson, showPrivate, signIn } from './app';
import { dayLabel, type DateLanguage } from '../src/lib/dates/labels';
import { INTL_LOCALES } from '../src/lib/i18n/locales';
import { createTranslator } from '../src/lib/i18n/translate';

/** The day the server stamps on something written now: both clocks stand at `FIXED_NOW`. */
const TODAY = FIXED_NOW.slice(0, 10);

/** Escaped, as a rendered date may carry a `.` that would match any character. */
const anyOf = (texts: string[]) =>
	new RegExp(texts.map((text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'));

// The passive side of an @-mention (docs/dev/02 §2.20.1); its people are invented so counts are exact, and another member's view is in `mentioned-in-repository.test.ts`.

// Built up case by case, so an early failure stops the file.
test.describe.configure({ mode: 'serial' });

/** The suite runs in English, so the dates it asserts are read the English way. */
const english: DateLanguage = { t: createTranslator('en'), intlLocale: INTL_LOCALES.en };

/** Whose journal and notes do the naming. */
const WRITER = 'Fabian Ineichen';
/** Who gets named, and whose page the list is read on. */
const NAMED = 'Rosmarie Tschopp';
/** The handle the picker inserts for her. */
const HANDLE = '@RosmarieTschopp';

const NOTE_MARKER = 'Znacht';
const ENTRY_MARKER = 'Wohlensee';
const PRIVATE_MARKER = 'Bircher';

/** Adds a person and lands on their page. */
async function addPerson(page: Page, first: string, last: string): Promise<void> {
	await page.goto('/contacts/new');
	await page.getByLabel('First name').fill(first);
	await page.getByLabel('Last name').fill(last);
	await page.getByRole('button', { name: 'Add person' }).click();
	await expect(page.getByRole('heading', { name: `${first} ${last}` })).toBeVisible();
	await appReady(page);
}

/** Opens the *Mentioned in* tab of the person whose page is showing. */
async function openMentions(page: Page): Promise<void> {
	await expect(page.locator('#section-mentions')).toBeVisible();
}

/** The rows of the list, optionally only those from one kind of writing. */
function references(page: Page, kind?: 'note' | 'journal') {
	const list = page.getByTestId('mentioned-in');
	return kind ? list.locator(`a[data-kind="${kind}"]`) : list.locator('a[data-kind]');
}

/** Writes a note on the person whose page is showing, naming `NAMED` through the picker. */
async function writeNote(page: Page, text: string): Promise<void> {
	await page.getByRole('button', { name: 'Add note' }).click();
	const field = page.getByRole('textbox', { name: 'Note' });
	await field.fill(`${text} mit `);
	await field.pressSequentially('@Rosmarie');
	await page.getByTestId('mention-picker').getByRole('option', { name: NAMED }).click();
	await expect(field).toHaveValue(`${text} mit ${HANDLE} `);
	await page.getByRole('button', { name: 'Add note' }).click();
	await expect(page.getByTestId('toast-notice')).toContainText('Saved');
}

/** Writes a journal entry on the person whose page is showing, naming `NAMED`. */
async function writeEntry(
	page: Page,
	text: string,
	visibility: 'shared' | 'private'
): Promise<void> {
	await page.getByRole('link', { name: 'Open journal' }).click();
	await appReady(page);
	await page.getByRole('button', { name: 'Write a moment' }).click();

	const field = page.getByRole('textbox', { name: 'Moment', exact: true });
	await field.fill(`${text} mit `);
	await field.pressSequentially('@Rosmarie');
	await page.getByTestId('mention-picker').getByRole('option', { name: NAMED }).click();
	if (visibility === 'private') {
		await page.getByRole('switch', { name: 'Share with household' }).uncheck({ force: true });
	}
	await page.getByRole('button', { name: 'Save moment' }).click();
	// Blurred on its author's screen until asked for (docs/dev/02 §2.10.1).
	if (visibility === 'private') await showPrivate(page);
	await expect(page.getByText(text)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
	await signIn(page);
});

test('leaves the card off the page while nobody has named this person', async ({ page }) => {
	await addPerson(page, 'Fabian', 'Ineichen');
	await addPerson(page, 'Rosmarie', 'Tschopp');

	// Passive, with nothing to add there: an empty card would only say "nothing" (docs/dev/05 §5.5).
	await expect(page.locator('#section-notes')).toBeVisible();
	await expect(page.locator('[data-mentions-settled]')).toBeAttached();
	await expect(page.locator('#section-mentions')).toHaveCount(0);
});

test('puts a note on the page of the person it names, not of the person it is about', async ({
	page
}) => {
	await openPerson(page, new RegExp(WRITER));
	await writeNote(page, NOTE_MARKER);

	// A note *about* him is no reference, and an empty list is not on the page (docs/dev/05 §5.5).
	await expect(page.locator('[data-mentions-settled]')).toBeAttached();
	await expect(page.locator('#section-mentions')).toHaveCount(0);

	await openPerson(page, new RegExp(NAMED));
	await openMentions(page);
	await expect(references(page, 'note')).toHaveCount(1);
	await expect(references(page, 'note')).toContainText(`in ${WRITER}’s notes`);
	await expect(references(page, 'note')).toContainText('by you');
	// The preview reads the stored token as her current name, not as `@{contact:…}`.
	await expect(references(page, 'note')).toContainText(`${NOTE_MARKER} mit @${NAMED}`);
	await expect(references(page, 'note')).toContainText(anyOf([dayLabel(english, TODAY)]));
});

test('reads a journal entry into the same list, from the same person', async ({ page }) => {
	await openPerson(page, new RegExp(WRITER));
	await writeEntry(page, ENTRY_MARKER, 'shared');

	await openPerson(page, new RegExp(NAMED));
	await openMentions(page);
	await expect(references(page)).toHaveCount(2);
	await expect(references(page, 'journal')).toHaveCount(1);
	await expect(references(page, 'journal')).toContainText(`in ${WRITER}’s journal`);
	await await expect(page.locator('#section-mentions > header')).toContainText('2');
});

test('follows a reference to where it is written', async ({ page }) => {
	await openPerson(page, new RegExp(NAMED));
	await openMentions(page);
	await references(page, 'note').click();

	// The writer's page, opened on the tab the note lives on rather than on his story.
	await expect(page.getByRole('heading', { name: WRITER })).toBeVisible();
	await expect(page.locator('#section-notes')).toBeVisible();
	await expect(page.getByText(`${NOTE_MARKER} mit`)).toBeVisible();
});

test('marks a private entry as private in the list of the person it names', async ({ page }) => {
	await openPerson(page, new RegExp(WRITER));
	await writeEntry(page, PRIVATE_MARKER, 'private');

	await openPerson(page, new RegExp(NAMED));
	await openMentions(page);
	await expect(references(page)).toHaveCount(3);

	const secret = references(page).filter({ hasText: PRIVATE_MARKER });
	await expect(secret).toHaveCount(1);
	await expect(secret).toContainText('private');
	// The positive control: the shared entry beside it carries no such mark.
	await expect(references(page).filter({ hasText: ENTRY_MARKER })).not.toContainText('private');

	// Measured (docs/dev/05 §5.5): the private mark must not push the day off the row's end.
	const day = secret.locator('span').filter({ hasText: /\d/ }).last();
	const mark = secret.getByText('private');
	const dayBox = await day.boundingBox();
	const markBox = await mark.boundingBox();
	expect(dayBox).not.toBeNull();
	expect(markBox).not.toBeNull();
	expect(dayBox!.x).toBeGreaterThan(markBox!.x);
});

test('has something to show on a freshly seeded household', async ({ page }) => {
	await openPerson(page, /Noah Brunner/);
	await openMentions(page);

	// The seed has Markus’ journal name Noah; the demo must not open on an empty tab.
	const fromMarkus = references(page, 'journal').filter({ hasText: 'Markus Brunner' });
	await expect(fromMarkus.first()).toContainText('@Noah Brunner');
});

test('says so when the lazy read fails, instead of dropping the card', async ({ page }) => {
	await page.goto('/contacts');
	// The server settles a failed read as `status: 'failed'`; the page data is rewritten to that.
	await page.route(/\/contacts\/[^/]+\/__data\.json/, async (route) => {
		const response = await route.fetch();
		const body = (await response.text()).replace('"read"', '"failed"');
		await route.fulfill({ response, body });
	});
	await page
		.getByRole('link', { name: new RegExp(NAMED) })
		.first()
		.click();

	await expect(page.locator('[data-mentions-settled]')).toBeAttached();
	await expect(page.getByTestId('mentioned-in-failed')).toBeVisible();
	await expect(
		page.getByRole('alert').filter({ hasText: 'Reload the page to try again' })
	).toBeVisible();
});
