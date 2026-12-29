import { describe, expect, it } from 'bun:test';
import { DESCRIPTION_FORM_MAX } from '../../../assistant/uniform';
import { createTranslator, loadCatalog } from '../../../i18n/translate';
import { LOCALES } from '../../../i18n/locales';
import type { Viewer } from '../../access/visibility';
import {
	descriptionFormOf,
	InvalidDescriptionFormError,
	setDescriptionForm,
	type DescriptionFormDeps
} from './description-form';
import { NotAnAdminError } from './remove-member';

const admin = { id: 'u1', householdId: 'h1', isAdmin: true };
const member = { id: 'u2', householdId: 'h1', isAdmin: false };
const stranger: Viewer = { id: 'u9', householdId: 'h2' };

/** A store per household that records every write, so "nothing was written" is asserted positively. */
function fakeDeps(): DescriptionFormDeps & { writes: [string, string | null][] } {
	const forms = new Map<string, string | null>();
	const writes: [string, string | null][] = [];
	return {
		writes,
		households: {
			async descriptionFormOf(householdId) {
				return forms.get(householdId) ?? null;
			},
			async saveDescriptionForm(householdId, form) {
				writes.push([householdId, form]);
				forms.set(householdId, form);
			}
		}
	};
}

describe('the household form for a description', () => {
	it('is null while none is saved', async () => {
		expect(await descriptionFormOf(fakeDeps(), member)).toBeNull();
	});

	it('takes a text of the full length from an admin and gives it to every member', async () => {
		const deps = fakeDeps();
		const form = 'x'.repeat(DESCRIPTION_FORM_MAX);

		await setDescriptionForm(deps, admin, form);

		expect(await descriptionFormOf(deps, member)).toBe(form);
	});

	it('trims, and measures the trimmed text', async () => {
		const deps = fakeDeps();
		const form = 'x'.repeat(DESCRIPTION_FORM_MAX);

		await setDescriptionForm(deps, admin, `  ${form}\n `);

		expect(deps.writes).toEqual([['h1', form]]);
	});

	it('keeps line breaks, a posted CRLF as one', async () => {
		const deps = fakeDeps();

		await setDescriptionForm(deps, admin, 'a\nb');
		await setDescriptionForm(deps, admin, 'a\r\nb');

		expect(deps.writes).toEqual([
			['h1', 'a\nb'],
			['h1', 'a\nb']
		]);
	});

	it.each([
		['one character too many', 'x'.repeat(DESCRIPTION_FORM_MAX + 1), 'at most 1000 characters'],
		['blank', '  ', 'Write what the description should look like'],
		['empty', '', 'Write what the description should look like']
	])('refuses a text that is %s and writes nothing', async (_, text, message) => {
		const deps = fakeDeps();

		const refused = setDescriptionForm(deps, admin, text);

		await expect(refused).rejects.toBeInstanceOf(InvalidDescriptionFormError);
		await expect(refused).rejects.toThrow(message);
		expect(deps.writes).toEqual([]);
	});

	it('goes back to the default with null', async () => {
		const deps = fakeDeps();
		await setDescriptionForm(deps, admin, 'Short.');

		await setDescriptionForm(deps, admin, null);

		expect(await descriptionFormOf(deps, member)).toBeNull();
		expect(deps.writes).toHaveLength(2);
	});

	it.each(['Mine.', null])('refuses a member writing %p', async (text) => {
		const deps = fakeDeps();

		await expect(setDescriptionForm(deps, member, text)).rejects.toBeInstanceOf(NotAnAdminError);
		expect(deps.writes).toEqual([]);
	});

	it('never reads another household’s form', async () => {
		const deps = fakeDeps();
		await setDescriptionForm(deps, admin, 'Ours.');

		expect(await descriptionFormOf(deps, stranger)).toBeNull();
	});
});

describe('the default form', () => {
	it.each(LOCALES)('exists in %s and fits the limit', async (locale) => {
		await loadCatalog(locale);
		const form = createTranslator(locale)('assistant.form.default');

		expect(form).toStartWith(
			locale === 'de'
				? 'Schreibe die Beschreibung auf Deutsch'
				: 'Rewrite the description in English'
		);
		expect(form.length).toBeLessThanOrEqual(DESCRIPTION_FORM_MAX);
	});
});
