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
