import { describe, expect, it } from 'bun:test';
import { segmentsOf, textOf } from '#lib/i18n/linked.js';
import { createTranslator } from '#lib/i18n/translate.js';
import { parentThroughSibling } from './reasons';

// A parent claim's reason names both facts, so the person offered appears in the sentence.

const en = createTranslator('en');
const de = createTranslator('de');

const otto = { id: 'p-otto', name: 'Otto Meier' };
const fabio = { id: 'p-fabio', name: 'Fabio Meier' };
const lisa = { id: 'p-lisa', name: 'Lisa Meier' };

describe('parentThroughSibling', () => {
	it('states both facts the claim follows from, in English', () => {
		expect(textOf(parentThroughSibling(otto, fabio, lisa)(en))).toBe(
			'Otto Meier is a parent of Fabio Meier, and Fabio Meier and Lisa Meier are siblings.'
		);
	});

	it('states them the way German states them', () => {
		expect(textOf(parentThroughSibling(otto, fabio, lisa)(de))).toBe(
			'Otto Meier ist ein Elternteil von Fabio Meier, und Fabio Meier und Lisa Meier sind Geschwister.'
		);
	});

	it('keeps every name followable, in both languages', () => {
		for (const t of [en, de]) {
			const people = segmentsOf(parentThroughSibling(otto, fabio, lisa)(t)).flatMap((segment) =>
				'person' in segment ? [segment.person.id] : []
			);
			expect(people).toEqual(['p-otto', 'p-fabio', 'p-fabio', 'p-lisa']);
		}
	});
});
