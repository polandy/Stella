import { describe, expect, it } from 'bun:test';
import { piecesOf } from './slots';

describe('piecesOf', () => {
	it('cuts a sentence at its slots, in the order the language placed them', () => {
		const say = (m: { actor: string; person: string }) =>
			`${m.person} wurde von ${m.actor} angelegt`;
		expect(piecesOf(['actor', 'person'], say)).toEqual([
			{ slot: 'person' },
			{ text: ' wurde von ' },
			{ slot: 'actor' },
			{ text: ' angelegt' }
		]);
	});

	it('leaves no empty text at either edge', () => {
		expect(piecesOf(['a'], (m) => m.a)).toEqual([{ slot: 'a' }]);
	});

	it('repeats a slot the sentence names twice', () => {
		expect(piecesOf(['a'], (m) => `${m.a} und ${m.a}`)).toEqual([
			{ slot: 'a' },
			{ text: ' und ' },
			{ slot: 'a' }
		]);
	});

	it('keeps digits in the language’s own words apart from the slots', () => {
		expect(piecesOf(['a'], (m) => `1 ${m.a} 2`)).toEqual([
			{ text: '1 ' },
			{ slot: 'a' },
			{ text: ' 2' }
		]);
	});
});
