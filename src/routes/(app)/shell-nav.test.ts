import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import { nav, phoneTabs, work } from './shell-nav';

describe('the shell navigation', () => {
	it('puts Todos, Gifts and Outings in a second desktop group, in that order', () => {
		expect(work.map((item) => item.href)).toEqual(['/todos', '/gifts', '/plans']);
		expect(work.map((item) => createTranslator('de')(item.label))).toEqual([
			'Todos',
			'Geschenke',
			'Unternehmungen'
		]);
	});

	it('leaves the phone tab bar at four destinations, none of the second group', () => {
		expect(phoneTabs.map((item) => item.href)).toEqual(['/', '/contacts', '/circles', '/graph']);
		for (const item of work) expect(phoneTabs).not.toContain(item);
	});

	it('marks exactly one destination active per path, nested paths included', () => {
		const active = (path: string) =>
			[...nav, ...work].filter((item) => item.match(path)).map((item) => item.href);
		expect(active('/')).toEqual(['/']);
		expect(active('/gifts/several')).toEqual(['/gifts']);
		expect(active('/plans')).toEqual(['/plans']);
		expect(active('/contacts/abc/journal')).toEqual(['/contacts']);
		expect(active('/on-this-day')).toEqual([]);
	});
});
