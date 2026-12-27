import { describe, expect, it } from 'bun:test';
import { reworded } from './rewording';

describe('reworded', () => {
	it.each([
		['the words alone', 'Mit Lea im Kino gewesen', 'Kino', 'Theater', 'Mit Lea im Theater gewesen'],
		['whatever their case', 'Mit Lea im KINO', 'kino', 'Theater', 'Mit Lea im Theater'],
		['several in a row', 'Im alten Zoo, Bern', 'alten Zoo', 'Tierpark', 'Im Tierpark, Bern'],
		[
			'every place that says them',
			'Kino, dann noch ein Kino',
			'Kino',
			'Bad',
			'Bad, dann noch ein Bad'
		],
		['with a slip', 'Mit Lea im Theater', 'Teater', 'Kino', 'Mit Lea im Kino'],
		['keeping one full stop', 'Im Kino. Schön war es', 'Kino', 'Zoo.', 'Im Zoo. Schön war es'],
		['keeping line breaks', 'Zoo\n\nEis', 'Eis', 'Kuchen', 'Zoo\n\nKuchen']
	])('replaces %s', (_, text, was, now, after) => {
		expect(reworded(text, was, now)).toBe(after);
	});

	it('takes the new words for the whole text when none are named to replace', () => {
		expect(reworded('Im Kino', '', ' Im Zoo ')).toBe('Im Zoo');
		expect(reworded('Im Kino', '—', 'Im Zoo')).toBe('Im Zoo');
	});

	it('leaves a text that says it already', () => {
		expect(reworded('Im Zoo Zürich', 'Zoo', 'Zoo Zürich')).toBe('Im Zoo Zürich');
		expect(reworded('Im Theater', 'Kino', 'Theater')).toBe('Im Theater');
	});

	it('gives up where the words are not there, a slip fits twice, or nothing new is said', () => {
		expect(reworded('Im Theater', 'Kino', 'Zoo')).toBeNull();
		expect(reworded('Kinos und Kinor', 'Kinoo', 'Zoo')).toBeNull();
		expect(reworded('Im Kino', 'Kino', '  ')).toBeNull();
		// Part of a word is not the word.
		expect(reworded('Im Kinosaal', 'Kino', 'Zoo')).toBeNull();
	});
});
