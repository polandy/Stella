import { describe, expect, it } from 'bun:test';
import { afterOf } from './proposal-after';

const contactId = 'lea';
type Proposed = Parameters<typeof afterOf>[0];

describe('afterOf', () => {
	const cases: [string, Proposed, string | null][] = [
		[
			'a school stage',
			{ type: 'field.add', payload: { contactId, kind: 'school', value: '4. Klasse' } },
			'4. Klasse'
		],
		[
			'no other field',
			{ type: 'field.add', payload: { contactId, kind: 'phone', value: '079 000 00 00' } },
			null
		],
		[
			'the year of birth an age gives',
			{ type: 'contact.birthEstimate', payload: { contactId, year: '2016' } },
			'2016'
		],
		['an archived person', { type: 'contact.archive', payload: { contactId } }, 'archived'],
		[
			'a moment’s text',
			{
				type: 'journal.edit',
				payload: { contactId, entryId: 'm1', body: 'Im Theater', title: null }
			},
			'Im Theater'
		],
		[
			'a note’s text with its title on the last line',
			{ type: 'note.edit', payload: { contactId, noteId: 'n1', body: 'Geige', title: 'Musik' } },
			'Geige\nMusik'
		],
		[
			'a description',
			{ type: 'contact.describe', payload: { contactId, description: 'Nachbarin' } },
			'Nachbarin'
		],
		['a gender', { type: 'contact.setGender', payload: { contactId, gender: 'female' } }, 'female'],
		[
			'nothing for a removal',
			{ type: 'journal.remove', payload: { contactId, entryId: 'm1' } },
			null
		]
	];
	for (const [what, command, after] of cases)
		it(`tells ${what}`, () => expect(afterOf(command)).toBe(after));

	it('is null for a command that does not read', () => {
		const payload = { contactId: '', gender: 'female' as const };
		expect(afterOf({ type: 'contact.setGender', payload })).toBeNull();
	});
});
