import { describe, expect, it } from 'bun:test';
import { nameInTwoLines } from './name-lines';

describe('nameInTwoLines', () => {
	it('keeps a short name on one line, tidying its spaces', () => {
		expect(nameInTwoLines('Eva Roth')).toBe('Eva Roth');
		expect(nameInTwoLines('  Eva   Roth ')).toBe('Eva Roth');
		expect(nameInTwoLines('')).toBe('');
	});

	it('breaks a long name at the most even space instead of cutting it', () => {
		expect(nameInTwoLines('Maria Magdalena Brunner')).toBe('Maria Magdalena\nBrunner');
		expect(nameInTwoLines('Hans Peter von Hohenberg')).toBe('Hans Peter\nvon Hohenberg');
	});

	it('never shows more than two lines, ending the second with an ellipsis', () => {
		const lines = nameInTwoLines(
			'Johann Wolfgang Maximilian Alexander von Habsburg-Lothringen'
		).split('\n');
		expect(lines).toHaveLength(2);
		expect(lines[1].endsWith('…')).toBe(true);
		expect(lines.every((line) => line.length <= 16)).toBe(true);
	});

	it('cuts one long word that has no space to break at', () => {
		expect(nameInTwoLines('Konstantinopolitanischer')).toBe('Konstantinopoli…');
	});
});

describe('a name with a dagger', () => {
	it('keeps the dagger on the line of the last word', () => {
		expect(nameInTwoLines('Karl Brunner-Keller\u00a0†')).toBe('Karl\nBrunner-Keller\u00a0†');
	});

	it('cuts a long word before the dagger, never the dagger', () => {
		expect(nameInTwoLines('Bartholomäus\u00a0†', 8)).toBe('Barth…\u00a0†');
	});
});
