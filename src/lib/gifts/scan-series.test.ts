import { describe, expect, it } from 'bun:test';
import type { CodeAnswer } from './code-form';
import { cardKind, cardFields, cardSaveLabel } from './scan-series';

const CODE = '4002051741938';
const item = { id: 'i', title: 'Stored', count: 2, free: 1, storedAt: 'Attic', photoId: null };
const inStock: CodeAnswer = { status: 'inStock', item };
const found: CodeAnswer = {
	status: 'found',
	title: 'Looked up',
	source: 'dnb',
	picture: null,
	description: 'A card game.'
};

describe('the card a scanned code opens', () => {
	it('waits for an answer while online, and keeps the code without a connection', () => {
		expect(cardKind({ answer: null, online: true })).toBe('looking');
		expect(cardKind({ answer: null, online: false })).toBe('later');
	});

	it('says what was answered', () => {
		expect(cardKind({ answer: found, online: true })).toBe('found');
		expect(cardKind({ answer: inStock, online: true })).toBe('inStock');
		expect(cardKind({ answer: { status: 'unknown' }, online: true })).toBe('unknown');
		expect(cardKind({ answer: { status: 'off' }, online: true })).toBe('byHand');
		expect(cardKind({ answer: { status: 'unavailable' }, online: true })).toBe('later');
	});

	it('labels its one button by what it does', () => {
		expect(cardSaveLabel('looking')).toBe('gifts.stock.scan.addNext');
		expect(cardSaveLabel('found')).toBe('gifts.stock.scan.addNext');
		expect(cardSaveLabel('unknown')).toBe('gifts.stock.scan.addNext');
		expect(cardSaveLabel('byHand')).toBe('gifts.stock.scan.addNext');
		expect(cardSaveLabel('inStock')).toBe('gifts.stock.scan.countNext');
		expect(cardSaveLabel('later')).toBe('gifts.stock.scan.keepNext');
	});
});

describe('what a card sends', () => {
	const entered = { code: CODE, name: '', count: 1, place: null };

	it('sends a found article with its whole description, shared and with no day bought', () => {
		expect(cardFields({ ...entered, answer: found, count: 3, place: 'Cellar' })).toEqual({
			ean: CODE,
			title: 'Looked up',
			count: '3',
			storedAt: 'Cellar',
			description: 'A card game.'
		});
	});

	it('leaves the description out where the source has none', () => {
		const answer = { ...found, description: null };
		expect(cardFields({ ...entered, answer })).toEqual({
			ean: CODE,
			title: 'Looked up',
			count: '1'
		});
	});

	it('counts on under the stored title and sends neither place nor description', () => {
		expect(cardFields({ ...entered, answer: inStock, place: 'Cellar' })).toEqual({
			ean: CODE,
			title: 'Stored',
			count: '1'
		});
	});

	it('sends the typed name where nothing is known, else the code', () => {
		const answer: CodeAnswer = { status: 'unknown' };
		expect(cardFields({ ...entered, answer, name: '  Kite  ' }).title).toBe('Kite');
		expect(cardFields({ ...entered, answer, name: '   ' }).title).toBe(CODE);
		expect(cardFields({ ...entered, answer: null }).title).toBe(CODE);
	});
});
