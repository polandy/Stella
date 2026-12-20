import { describe, expect, it } from 'bun:test';
import { addableFieldKinds, CONTACT_FIELD_KINDS, isContactFieldKind } from './contact-fields';

// Contact field kinds (docs/dev/02 §2.3): a form field is one only if the list names it.

describe('isContactFieldKind', () => {
	it('knows the kinds a field can have, and nothing else', () => {
		expect(isContactFieldKind('phone')).toBe(true);
		expect(isContactFieldKind('custom')).toBe(true);
		expect(isContactFieldKind('fax')).toBe(false);
		expect(isContactFieldKind('')).toBe(false);
	});
});

describe('addableFieldKinds', () => {
	it('offers every kind to a person without fields', () => {
		expect(addableFieldKinds([])).toEqual([...CONTACT_FIELD_KINDS]);
	});

	it('leaves out the school stage once one is there, never a kind a person has many of', () => {
		const kinds = addableFieldKinds([{ kind: 'school' }, { kind: 'phone' }]);
		expect(kinds).not.toContain('school');
		expect(kinds).toEqual(CONTACT_FIELD_KINDS.filter((kind) => kind !== 'school'));
	});
});
