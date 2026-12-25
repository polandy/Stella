import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import { otherEndRole, relationshipRoleLabel, roleTermLabel } from './roles';

const en = createTranslator('en');
const de = createTranslator('de');

describe('otherEndRole', () => {
	it('reads a generation from the far end: the page is the parent, so the other is the child', () => {
		expect(otherEndRole({ typeKey: 'parent_child', side: 'forward' })).toBe('child');
		expect(otherEndRole({ typeKey: 'parent_child', side: 'reverse' })).toBe('parent');
		expect(otherEndRole({ typeKey: 'grandparent_grandchild', side: 'forward' })).toBe('grandchild');
		expect(otherEndRole({ typeKey: 'aunt_uncle_niece_nephew', side: 'reverse' })).toBe(
			'aunt-uncle'
		);
		expect(otherEndRole({ typeKey: 'mentor_mentee', side: 'forward' })).toBe('mentee');
	});

	it('reads a tie that is the same from both sides the same either way', () => {
		for (const side of ['forward', 'reverse'] as const) {
			expect(otherEndRole({ typeKey: 'spouse', side })).toBe('spouse');
			expect(otherEndRole({ typeKey: 'sibling', side })).toBe('sibling');
			expect(otherEndRole({ typeKey: 'colleague', side })).toBe('colleague');
		}
	});

	it('names no role for a type the household made up', () => {
		expect(otherEndRole({ typeKey: 'godparent_of', side: 'forward' })).toBeNull();
		expect(otherEndRole({ typeKey: '' })).toBeNull();
	});
});

describe('relationshipRoleLabel', () => {
	const daughter = { typeKey: 'parent_child', side: 'forward' as const, label: 'Parent of' };

	it('says the role with the other person’s gender where it is on record', () => {
		expect(relationshipRoleLabel(en, daughter, 'female')).toBe('Daughter');
		expect(relationshipRoleLabel(de, daughter, 'female')).toBe('Tochter');
		expect(relationshipRoleLabel(en, daughter, 'male')).toBe('Son');
		expect(relationshipRoleLabel(en, daughter, 'neutral')).toBe('Child');
	});

	it('says a parent or child with the tie’s kind', () => {
		const mother = { typeKey: 'parent_child', side: 'reverse' as const, label: 'Child of' };
		expect(relationshipRoleLabel(de, { ...mother, parentKind: 'foster' }, 'female')).toBe(
			'Pflegemutter'
		);
		expect(relationshipRoleLabel(en, { ...mother, parentKind: 'adoptive' }, 'male')).toBe(
			'Adoptive father'
		);
		expect(relationshipRoleLabel(de, { ...daughter, parentKind: 'step' }, 'female')).toBe(
			'Stieftochter'
		);
		expect(relationshipRoleLabel(en, { ...daughter, parentKind: 'adoptive' }, 'neutral')).toBe(
			'Adopted child'
		);
		expect(relationshipRoleLabel(en, { ...daughter, parentKind: 'biological' }, 'female')).toBe(
			'Daughter'
		);
		expect(otherEndRole({ ...mother, parentKind: 'foster' })).toBe('parent');
	});

	it('borrows the worked-out relatives’ words for the terms they share', () => {
		const grandson = { typeKey: 'grandparent_grandchild', side: 'forward' as const, label: '' };
		expect(relationshipRoleLabel(en, grandson, 'male')).toBe('Grandson');
		expect(relationshipRoleLabel(de, { typeKey: 'sibling', label: '' }, 'female')).toBe(
			'Schwester'
		);
	});

	it('says every built-in tie in both languages', () => {
		const keys = [
			'parent_child',
			'grandparent_grandchild',
			'great_grandparent_great_grandchild',
			'sibling',
			'half_sibling',
			'aunt_uncle_niece_nephew',
			'godparent_godchild',
			'cousin',
			'parent_in_law_child_in_law',
			'sibling_in_law',
			'partner',
			'spouse',
			'friend',
			'colleague',
			'mentor_mentee',
			'neighbor',
			'acquaintance',
			'knows',
			'other'
		];
		for (const t of [en, de])
			for (const typeKey of keys)
				for (const side of ['forward', 'reverse'] as const)
					for (const variant of ['male', 'female', 'neutral'] as const) {
						const said = relationshipRoleLabel(t, { typeKey, side, label: 'stored' }, variant);
						expect(said).not.toBe('stored');
						expect(said).not.toContain('.');
					}
	});

	it('falls back to the far side’s own words for a household’s type', () => {
		const godchild = { typeKey: 'godparent_of', side: 'forward' as const, label: 'Godparent of' };
		expect(relationshipRoleLabel(en, godchild, 'female', 'Godchild of')).toBe('Godchild of');
		// With nothing better to say, the row's own label is still the truth from the page's side.
		expect(relationshipRoleLabel(en, godchild, 'female')).toBe('Godparent of');
	});
});

describe('godparent_godchild', () => {
	it('names godparent and godchild, in both languages', () => {
		const elder = { typeKey: 'godparent_godchild', side: 'forward' as const, label: 'stored' };
		const child = { ...elder, side: 'reverse' as const };
		expect(relationshipRoleLabel(de, child, 'male')).toBe('Pate');
		expect(relationshipRoleLabel(de, child, 'female')).toBe('Patin');
		expect(relationshipRoleLabel(en, child, 'neutral')).toBe('Godparent');
		expect(relationshipRoleLabel(de, elder, 'male')).toBe('Patenkind');
		expect(relationshipRoleLabel(en, elder, 'female')).toBe('Goddaughter');
	});
});

describe('cares_for', () => {
	it('names the carer and the one looked after, in both languages', () => {
		const carer = { typeKey: 'cares_for', side: 'forward' as const, label: 'stored' };
		const cared = { typeKey: 'cares_for', side: 'reverse' as const, label: 'stored' };
		expect(relationshipRoleLabel(de, cared, 'female')).toBe('Tagesmutter');
		expect(relationshipRoleLabel(de, cared, 'male')).toBe('Tagesvater');
		expect(relationshipRoleLabel(en, carer, 'neutral')).toBe('Looked after');
	});
});

describe('roleTermLabel', () => {
	it('says a role on its own, in the kinship engine’s words where it shares them', () => {
		expect(roleTermLabel(en, 'parent', 'male')).toBe('Father');
		expect(roleTermLabel(de, 'grandparent', 'female')).toBe('Großmutter');
		expect(roleTermLabel(en, 'aunt-uncle', 'male')).toBe('Uncle');
		expect(roleTermLabel(de, 'friend', 'neutral')).not.toContain('.');
	});
});
