import { describe, expect, it } from 'bun:test';
import { Glob } from 'bun';
import { readFileSync } from 'node:fs';
import { de } from './de';
import { en } from './en';

/** A key is in use when it stands quoted, or when a template builds it from a prefix (`pwa.install.byHand.${…}`). */
function sourcesOutsideCatalogues(): string {
	return [...new Glob('{src,e2e}/**/*.{ts,svelte}').scanSync()]
		.filter((path) => !path.includes('i18n/messages/'))
		.map((path) => readFileSync(path, 'utf8'))
		.join('\n');
}

// The compiler types each German module against English; this guards that every area is merged into both barrels.

const LOWER_CASE_START = /^[a-zäöüß]/;

/** A message as a line: functions run with sample parameters, so a template is checked as well as a string. */
function streamLine(value: unknown): string {
	if (typeof value === 'string') return value;
	const params = new Proxy(
		{},
		{
			get: (_target, name) =>
				name === 'self' || name === 'yours'
					? false
					: name === 'count'
						? 2
						: name === 'names'
							? ['Xy', 'Xy']
							: 'Xy'
		}
	);
	return (value as (p: object) => string)(params);
}

describe('message catalogues', () => {
	it('speak the same keys in every language', () => {
		expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort());
	});

	it('leave a message empty only where English leaves it empty too', () => {
		// Words around a link may be empty in one language ("linked A → B" has no tail in English).
		const empty = Object.entries(de)
			.filter(([, value]) => value === '')
			.filter(([key]) => en[key as keyof typeof en] !== '');
		expect(empty).toEqual([]);
	});

	it('translate every message rather than copying the English one', () => {
		// Proper nouns may match; a wholesale copied area would show up as a run of untranslated sentences.
		const copied = Object.entries(en).filter(
			([key, value]) =>
				typeof value === 'string' &&
				value.split(' ').length > 3 &&
				de[key as keyof typeof de] === value
		);
		expect(copied).toEqual([]);
	});

	it('English calls the relationship view Map in the navigation', () => {
		expect(en['nav.graph']).toBe('Map');
	});

	it('no English message says graph', () => {
		const saying = Object.entries(en).filter(([, value]) => /\bgraph\b/i.test(streamLine(value)));
		expect(saying.map(([key]) => key)).toEqual([]);
	});

	it('hold no message nothing says', () => {
		// Dead copy in two languages drifts unseen, and the parity check above keeps it alive.
		const text = sourcesOutsideCatalogues();
		const prefixes = [...text.matchAll(/[`'"]([a-zA-Z][\w.]*\.)\$\{/g)].map((m) => m[1]!);
		// One pass over the text: a lookup per key, not a search of every file per key.
		const quoted = new Set([...text.matchAll(/([`'"])([a-zA-Z][\w.-]*)\1/g)].map((m) => m[2]!));
		const unused = Object.keys(en).filter(
			(key) => !quoted.has(key) && !prefixes.some((prefix) => key.startsWith(prefix))
		);
		expect(unused).toEqual([]);
	});
});

// A message is a whole sentence with parameters; a part a component styles or links arrives through a slot (docs/dev/08 §8.7).
describe('message catalogues as whole sentences', () => {
	const sourceOf = (value: unknown): string => (typeof value === 'string' ? value : String(value));
	/** A bare suffix such as `s Tagebuch` or `’s journal` only makes sense glued to a name. */
	const BARE_SUFFIX = /^(?:\(?\w*(?:, \w+)*\)?\s*=>\s*)?[`'"]?(?:['’]s\b|s [A-ZÄÖÜ])/;

	it.each([
		['en', en],
		['de', de]
	])('leave no %s message as a bare name suffix', (_language, catalogue) => {
		const fragments = Object.entries(catalogue).filter(([, value]) =>
			BARE_SUFFIX.test(sourceOf(value))
		);
		expect(fragments.map(([key]) => key)).toEqual([]);
	});

	it.each([
		['en', en],
		['de', de]
	])(
		'start every %s stream line with its actor, never a lower-case verb',
		(_language, catalogue) => {
			const fragments = Object.entries(catalogue)
				.filter(([key]) => key.startsWith('home.stream.'))
				.map(([key, value]) => [key, streamLine(value)] as const)
				.filter(([, line]) => LOWER_CASE_START.test(line));
			expect(fragments.map(([key]) => key)).toEqual([]);
		}
	);

	it('flags what it is meant to flag', () => {
		expect(LOWER_CASE_START.test(streamLine('entfernte Notiz'))).toBe(true);
		expect(
			LOWER_CASE_START.test(streamLine((p: { actor: string }) => `entfernte ${p.actor}`))
		).toBe(true);
		expect(
			LOWER_CASE_START.test(streamLine((p: { actor: string }) => `${p.actor} entfernte`))
		).toBe(false);
		expect(BARE_SUFFIX.test('s Tagebuch')).toBe(true);
		expect(BARE_SUFFIX.test('’s journal')).toBe(true);
		expect(BARE_SUFFIX.test('(p) => `s Tagebuch`')).toBe(true);
		expect(BARE_SUFFIX.test('Sorry')).toBe(false);
		expect(BARE_SUFFIX.test('(p) => `${p.name}s Tagebuch`')).toBe(false);
	});
});
