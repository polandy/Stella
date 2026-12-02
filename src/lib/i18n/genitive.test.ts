import { describe, expect, it } from 'bun:test';
import { genitive } from './genitive';

describe('genitive', () => {
	it('adds an s to an ordinary name', () => {
		expect(genitive('Nina')).toBe('Ninas');
		expect(genitive('Markus')).toBe('Markus’');
	});

	it('puts an apostrophe after s, ss, x, z and ß', () => {
		expect(genitive('Thomas')).toBe('Thomas’');
		expect(genitive('Hans')).toBe('Hans’');
		expect(genitive('Max')).toBe('Max’');
		expect(genitive('Franz')).toBe('Franz’');
		expect(genitive('Voss')).toBe('Voss’');
		expect(genitive('Gauß')).toBe('Gauß’');
	});

	it('ignores the case of the last letter', () => {
		expect(genitive('MAX')).toBe('MAX’');
	});
});
