import { describe, expect, it } from 'bun:test';
import type { Picks } from './person-change';
import { NOBODY } from './person-facts';
import { descriptionChange, genderChange } from './profile-change';

const picksOf = (text?: string, choice?: string): Picks => ({
	contactId: 'lea',
	text: () => text,
	choice: () => choice,
	day: undefined
});
const lea = { ...NOBODY, description: 'Nachbarin', gender: 'female' as const };

describe('descriptionChange', () => {
	it('replaces the description, the old one shown and expected', () => {
		expect(descriptionChange('Freundin', lea, picksOf())).toMatchObject({
			blocked: null,
			expect: 'Nachbarin',
			fields: [{ name: 'description', before: 'Nachbarin', after: 'Freundin', edit: 'text' }],
			command: {
				type: 'contact.describe',
				payload: { contactId: 'lea', description: 'Freundin' }
			}
		});
	});

	it('sends what the member typed, trimmed, and nothing emptied or already so', () => {
		const sent = (typed: string) => descriptionChange('Freundin', lea, picksOf(typed));
		expect(sent(' Kollegin ').command?.payload).toMatchObject({ description: 'Kollegin' });
		expect(sent('  ')).toMatchObject({ blocked: 'empty', command: null });
		expect(sent('Nachbarin ')).toMatchObject({ blocked: 'onRecord', command: null });
	});

	it('has no old one where none is on record', () => {
		expect(descriptionChange('Freundin', NOBODY, picksOf())).toMatchObject({
			expect: null,
			fields: [{ before: null }]
		});
	});
});

describe('genderChange', () => {
	it('sets the one said, or the one picked instead', () => {
		expect(genderChange('diverse', lea, picksOf())).toMatchObject({
			expect: 'female',
			fields: [{ name: 'gender', before: 'female', after: 'diverse' }],
			command: { type: 'contact.setGender', payload: { contactId: 'lea', gender: 'diverse' } }
		});
		expect(genderChange('diverse', lea, picksOf(undefined, 'male')).command?.payload).toMatchObject(
			{ gender: 'male' }
		);
	});

	it('has nothing to do where it is on record', () => {
		expect(genderChange('female', lea, picksOf())).toMatchObject({
			blocked: 'onRecord',
			command: null
		});
	});
});
