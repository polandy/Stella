import { describe, expect, it } from 'bun:test';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import type { Contact } from '../contacts/contacts';
import { ContactGoneError } from '../contacts/require-visible';
import {
	addContactField,
	editContactField,
	ContactFieldGoneError,
	InvalidContactFieldError,
	type ContactField,
	fieldHref,
	removeContactField,
	type ContactFieldRepository,
	type NewContactField
} from './contact-fields';

describe('fieldHref', () => {
	it('builds a tel: link, stripping formatting', () => {
		expect(fieldHref('phone', '+41 79 123 45 67')).toBe('tel:+41791234567');
	});

	it('builds a mailto: link', () => {
		expect(fieldHref('email', 'andy@example.test')).toBe('mailto:andy@example.test');
	});

	it('ensures a scheme for url fields', () => {
		expect(fieldHref('url', 'example.test')).toBe('https://example.test');
		expect(fieldHref('url', 'http://example.test')).toBe('http://example.test');
	});

	it('returns null for kinds without a natural link', () => {
		expect(fieldHref('address', 'Bahnhofstrasse 1, Zürich')).toBeNull();
		expect(fieldHref('social', '@handle')).toBeNull();
		expect(fieldHref('custom', 'anything')).toBeNull();
	});
});

const NOW = 1_700_000_000_000;
const clock: Clock = { now: () => NOW };
const idGen = (v: string): IdGenerator => ({ next: () => v });

const onRecord: ContactField = {
	id: 'field-1',
	contactId: 'contact-1',
	kind: 'phone',
	label: 'Mobile',
	value: '079 555 00 11',
	meta: null,
	sortOrder: 0,
	createdAt: 1,
	updatedAt: 1
};

function fakeRepo() {
	let inserted: NewContactField | null = null;
	let replacesKind: boolean | undefined;
	const updates: unknown[] = [];
	const removed: { contactId: string; fieldId: string }[] = [];
	const repo: ContactFieldRepository = {
		insert: async (f, options) => {
			inserted = f;
			replacesKind = options?.replacesKind;
		},
		listForContactVisibleTo: async (_viewer, contactId) =>
			contactId === 'contact-1' ? [onRecord] : [],
		remove: async (contactId, fieldId) => {
			removed.push({ contactId, fieldId });
		},
		update: async (contactId, fieldId, change) => {
			updates.push({ contactId, fieldId, ...change });
		}
	};
	return {
		repo,
		get inserted() {
			return inserted;
		},
		get replacesKind() {
			return replacesKind;
		},
		updates,
		removed
	};
}

/** Only `contact-1` is a person the viewer sees. */
const contacts = {
	findByIdVisibleTo: async (_viewer: unknown, id: string) =>
		id === 'contact-1' ? ({ id } as Contact) : null
};
const viewer = { id: 'u1', householdId: 'h1' };

const deps = (repo: ContactFieldRepository) => ({
	fields: repo,
	contacts,
	ids: idGen('field-1'),
	clock
});

describe('addContactField', () => {
	it('lets a school stage replace the one there, and keeps every other kind beside its kin', async () => {
		const school = fakeRepo();
		await addContactField(deps(school.repo), {
			contactId: 'contact-1',
			kind: 'school',
			value: '2. Klasse (2026/27)'
		});
		const phone = fakeRepo();
		await addContactField(deps(phone.repo), { contactId: 'contact-1', kind: 'phone', value: '1' });
		expect([school.replacesKind, phone.replacesKind]).toEqual([true, false]);
		expect(school.inserted).toMatchObject({ kind: 'school', value: '2. Klasse (2026/27)' });
	});

	it('persists a field with a normalised label and timestamps', async () => {
		const f = fakeRepo();
		const id = await addContactField(deps(f.repo), {
			contactId: 'contact-1',
			kind: 'phone',
			label: '  Mobile  ',
			value: '+41 79 123 45 67'
		});
		expect(id).toBe('field-1');
		expect(f.inserted).toMatchObject({
			id: 'field-1',
			contactId: 'contact-1',
			kind: 'phone',
			label: 'Mobile',
			value: '+41 79 123 45 67',
			createdAt: NOW
		});
	});

	it('rejects an empty value', async () => {
		const f = fakeRepo();
		await expect(
			addContactField(deps(f.repo), { contactId: 'c', kind: 'email', value: '   ' })
		).rejects.toBeInstanceOf(InvalidContactFieldError);
	});

	it('rejects an unknown kind', async () => {
		const f = fakeRepo();
		await expect(
			// @ts-expect-error testing runtime guard against an invalid kind
			addContactField(deps(f.repo), { contactId: 'c', kind: 'telepathy', value: 'x' })
		).rejects.toBeInstanceOf(InvalidContactFieldError);
	});
});

describe('editContactField', () => {
	it('rewrites the label and value, trimmed, a blank label as none', async () => {
		const f = fakeRepo();
		await editContactField(deps(f.repo), viewer, {
			contactId: 'contact-1',
			fieldId: 'field-1',
			label: '   ',
			value: '  Thunstrasse 12\n3074 Muri  '
		});
		expect(f.updates).toEqual([
			{
				contactId: 'contact-1',
				fieldId: 'field-1',
				label: null,
				value: 'Thunstrasse 12\n3074 Muri',
				updatedAt: NOW
			}
		]);
	});

	it('refuses an empty value: taking a field off is removing it', async () => {
		const f = fakeRepo();
		await expect(
			editContactField(deps(f.repo), viewer, {
				contactId: 'contact-1',
				fieldId: 'field-1',
				label: null,
				value: ' '
			})
		).rejects.toBeInstanceOf(InvalidContactFieldError);
		expect(f.updates).toEqual([]);
	});
});

describe('editContactField on what is on record', () => {
	it('keeps the label when none is sent', async () => {
		const f = fakeRepo();
		const change = { contactId: 'contact-1', fieldId: 'field-1', value: '044 555 12 34' };
		await editContactField(deps(f.repo), viewer, change);
		expect(f.updates).toMatchObject([{ label: 'Mobile', value: '044 555 12 34' }]);
	});

	it('refuses a field gone meanwhile and a person the viewer does not see, writing nothing', async () => {
		const f = fakeRepo();
		const edit = (contactId: string, fieldId: string) =>
			editContactField(deps(f.repo), viewer, { contactId, fieldId, value: 'x' });
		await expect(edit('contact-1', 'gone')).rejects.toBeInstanceOf(ContactFieldGoneError);
		await expect(edit('hidden', 'field-1')).rejects.toBeInstanceOf(ContactGoneError);
		expect(f.updates).toEqual([]);
	});
});

describe('removeContactField', () => {
	it('scopes the delete to the contact it belongs to', async () => {
		const f = fakeRepo();
		await removeContactField(deps(f.repo), viewer, { contactId: 'contact-1', fieldId: 'field-1' });
		expect(f.removed).toEqual([{ contactId: 'contact-1', fieldId: 'field-1' }]);
	});

	it('refuses a person the viewer does not see, removing nothing', async () => {
		const f = fakeRepo();
		await expect(
			removeContactField(deps(f.repo), viewer, { contactId: 'hidden', fieldId: 'field-1' })
		).rejects.toBeInstanceOf(ContactGoneError);
		expect(f.removed).toEqual([]);
	});
});
