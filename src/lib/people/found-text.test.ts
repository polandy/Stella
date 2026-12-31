import { describe, expect, it } from 'bun:test';
import { foundText } from './found-text';

const beat = { displayName: 'Beat Amsler', firstName: 'Beat', lastName: 'Amsler' };
const shown = (person: Parameters<typeof foundText>[0], query: string) => {
	const found = foundText(person, query);
	return found && [found.field, `${found.before}[${found.match}]${found.after}`];
};

describe('foundText', () => {
	it('splits the description around the match, as written', () => {
		expect(shown({ ...beat, description: 'Bruder von Änne' }, 'anne')).toEqual([
			'description',
			'Bruder von [Änne]'
		]);
	});

	it('says nothing when a name explains the match', () => {
		expect(foundText({ ...beat, description: 'Beat vom Chor' }, 'beat')).toBeNull();
	});

	it('says nothing when only the job holds the words', () => {
		const cook = { ...beat, description: 'Aus Thun', jobTitle: 'Koch' };
		expect(foundText(cook, 'koch')).toBeNull();
	});

	it('falls back on how and where they were met', () => {
		expect(shown({ ...beat, howWeMet: 'Am Fest von Anna' }, 'anna')).toEqual([
			'met',
			'Am Fest von [Anna]'
		]);
		expect(shown({ ...beat, metPlace: 'Annaberg' }, 'anna')).toEqual(['met', '[Anna]berg']);
	});

	it('cuts a long lead at a word, so the match stays on a phone’s line', () => {
		const description = 'Spielt im Orchester die zweite Geige neben Anna und Urs';
		expect(shown({ ...beat, description }, 'anna')).toEqual([
			'description',
			'…Geige neben [Anna] und Urs'
		]);
	});

	it('keeps a lead of 24 characters whole', () => {
		const lead = 'Aus dem Chor, singt mit ';
		expect(lead).toHaveLength(24);
		expect(shown({ ...beat, description: `${lead}Anna` }, 'anna')).toEqual([
			'description',
			`${lead}[Anna]`
		]);
	});

	it('marks the word the names do not hold', () => {
		expect(shown({ ...beat, description: 'Beat aus Bern' }, 'beat bern')).toEqual([
			'description',
			'Beat aus [Bern]'
		]);
	});

	it('prefers the start of a word to the inside of an earlier one', () => {
		expect(shown({ ...beat, description: 'Johanna und Anna' }, 'anna')).toEqual([
			'description',
			'Johanna und [Anna]'
		]);
	});

	it('finds a word typed with a decomposed accent, the text decomposed or not', () => {
		const typed = `ju${String.fromCharCode(0x308)}rg`;
		for (const description of ['Bruder von Jürg', `Bruder von ${'Jürg'.normalize('NFD')}`])
			expect(shown({ ...beat, description }, typed)).toEqual(['description', 'Bruder von [Jürg]']);
	});

	it('marks the word that starts one before an earlier word typed that is only inside one', () => {
		expect(shown({ ...beat, description: 'Johanna und Urs' }, 'anna urs')).toEqual([
			'description',
			'Johanna und [Urs]'
		]);
	});

	it('drops the space around the text', () => {
		expect(shown({ ...beat, description: '  Pate\n von Anna ' }, 'anna')).toEqual([
			'description',
			'Pate von [Anna]'
		]);
	});

	it('cuts a lead without a space inside the word, never inside a character', () => {
		const description = `${'😀'.repeat(20)}-Anna`;
		expect(shown({ ...beat, description }, 'anna')).toEqual([
			'description',
			`…${'😀'.repeat(11)}-[Anna]`
		]);
	});

	it('cuts inside a long word when the last space stands too far back', () => {
		const description = `ab ${'z'.repeat(60)}-Anna`;
		expect(shown({ ...beat, description }, 'anna')).toEqual([
			'description',
			`…${'z'.repeat(11)}-[Anna]`
		]);
	});

	it('finds nothing for an empty query or empty texts', () => {
		expect(foundText({ ...beat, description: 'Bruder' }, ' ')).toBeNull();
		expect(foundText({ ...beat, description: null }, 'anna')).toBeNull();
	});
});
