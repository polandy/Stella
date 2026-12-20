import { describe, expect, it } from 'bun:test';
import { foldForSearch, foldSnippetChar } from './fold';

/** A combining acute accent: `e` followed by it is how some keyboards and imports write `é`. */
const COMBINING_ACUTE = String.fromCharCode(0x301);

describe('foldForSearch', () => {
	it('drops accents and case, so a plain and an accented spelling fold alike', () => {
		expect(foldForSearch('Aurélien')).toBe('aurelien');
		expect(foldForSearch('AURELIEN')).toBe('aurelien');
		expect(foldForSearch('éèêëàâäçïîöôüûùñÿ')).toBe('eeeeaaaciioouuuny');
	});

	it('folds a decomposed accent like a precomposed one', () => {
		expect(foldForSearch(`Aure${COMBINING_ACUTE}lien`)).toBe('aurelien');
	});

	it('leaves letters without a decomposition, as the search index does', () => {
		expect(foldForSearch('Straße Øster Łukasz Æsir')).toBe('straße øster łukasz æsir');
	});

	it('does not transliterate German umlauts the long way', () => {
		expect(foldForSearch('Müller')).toBe('muller');
		expect(foldForSearch('Mueller')).toBe('mueller');
	});

	it('folds Latin letters only, as the index does, so another script is never broken apart', () => {
		expect(foldForSearch('Nguyễn Đặng')).toBe('nguyen đang');
		expect(foldForSearch('Йорг Ελένη')).toBe('йорг ελένη');
		expect(foldForSearch('안녕 が')).toBe('안녕 が');
	});

	it('keeps the Latin letters whose mark sits on another letter with a mark, as the index does', () => {
		expect(foldForSearch('ǣ ǿ ǡ')).toBe('ǣ ǿ ǡ');
	});

	it('keeps spacing and punctuation as typed', () => {
		expect(foldForSearch('  Jean-Rémi ')).toBe('  jean-remi ');
		expect(foldForSearch('')).toBe('');
	});
});

describe('foldSnippetChar', () => {
	it('folds one character to one, so an index into the folded text is one into the original', () => {
		expect(foldSnippetChar('É')).toBe('e');
		expect(foldSnippetChar('ß')).toBe('ß');
	});

	it('keeps a character whose fold is not one character long', () => {
		expect(foldSnippetChar(COMBINING_ACUTE)).toBe(COMBINING_ACUTE);
		expect(foldSnippetChar('İ')).toBe('i');
	});

	it('keeps a Hangul syllable whole', () => {
		expect(foldSnippetChar('안')).toBe('안');
	});
});
