import { describe, expect, it } from 'bun:test';
import { searchedTag, toFtsQuery } from './query';

describe('toFtsQuery', () => {
	it('makes each token a prefix match', () => {
		expect(toFtsQuery('Hans')).toBe('hans*');
		expect(toFtsQuery('Hans Mül')).toBe('hans* mul*');
	});

	it('folds accents as the index does, a decomposed one too, so a word is never split at its accent', () => {
		expect(toFtsQuery('Aurélien')).toBe('aurelien*');
		expect(toFtsQuery(`Noe${String.fromCharCode(0x301)}mie`)).toBe('noemie*');
	});

	it('leaves the marks of other scripts, which the index keeps too', () => {
		expect(toFtsQuery('Йорг 안녕')).toBe('йорг* 안녕*');
	});

	it('strips FTS syntax and neutralises operators', () => {
		expect(toFtsQuery('a" OR (b)')).toBe('a* or* b*');
	});

	it('returns an empty string for blank input', () => {
		expect(toFtsQuery('   ')).toBe('');
		expect(toFtsQuery('!!! ??? ')).toBe('');
	});
});

describe('searchedTag', () => {
	it('reads an input that is one #tag as the tag’s key', () => {
		expect(searchedTag('#Hike')).toBe('hike');
		expect(searchedTag('  #Bärg-Tour ')).toBe('bärg-tour');
	});

	it('is null for words, several tags, or a # that is no tag', () => {
		expect(searchedTag('hike')).toBeNull();
		expect(searchedTag('#hike #lake')).toBeNull();
		expect(searchedTag('#hike lake')).toBeNull();
		expect(searchedTag('#2024')).toBeNull();
		expect(searchedTag('#')).toBeNull();
	});
});
