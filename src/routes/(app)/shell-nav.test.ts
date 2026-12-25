import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import { coming, nav, peopleViews, phoneTabs, settings, work } from './shell-nav';

describe('the shell navigation', () => {
	it('puts Todos, Gifts and Outings in a second desktop group, in that order', () => {
		expect(work.map((item) => item.href)).toEqual(['/todos', '/gifts', '/plans']);
		expect(work.map((item) => createTranslator('de')(item.label))).toEqual([
			'Todos',
			'Geschenke',
			'Unternehmungen'
		]);
	});

	it("the phone's tabs are Home, People, Coming up and Search around the pencil", () => {
		expect(phoneTabs.map((tab) => createTranslator('en')(tab.label))).toEqual([
			'Home',
			'People',
			'Coming up',
			'Search'
		]);
		expect(phoneTabs.map((tab) => createTranslator('de')(tab.label))).toEqual([
			'Start',
			'Menschen',
			'Kommt bald',
			'Suche'
		]);
		expect(phoneTabs.map((tab) => tab.icon)).toEqual(['home', 'people', 'calendar', 'search']);
		expect(phoneTabs.map((tab) => (tab.kind === 'link' ? tab.href : null))).toEqual([
			'/',
			'/contacts',
			'/coming',
			null
		]);
	});

	const currentTabs = (path: string) =>
		phoneTabs.filter((tab) => tab.match(path)).map((tab) => createTranslator('en')(tab.label));

	it("People is current on a circle's page and on the map", () => {
		for (const path of ['/contacts/abc', '/circles', '/circles/abc', '/graph'])
			expect(currentTabs(path)).toEqual(['People']);
	});

	it('Coming up opens /coming and is current there and on /todos, /gifts, /plans', () => {
		expect(phoneTabs[2]).toMatchObject({ kind: 'link', href: '/coming' });
		for (const path of ['/coming', '/todos', '/gifts', '/gifts/several', '/plans'])
			expect(currentTabs(path)).toEqual(['Coming up']);
	});

	it('Search is never current and has no address', () => {
		const search = phoneTabs.find((tab) => tab.kind === 'search');
		expect(search).toBeDefined();
		expect(search).not.toHaveProperty('href');
		for (const path of ['/', '/search', '/contacts', '/todos', '/settings'])
			expect(search?.match(path)).toBe(false);
	});

	it('Home is current on / only, not on /contacts', () => {
		expect(currentTabs('/')).toEqual(['Home']);
		expect(currentTabs('/contacts')).toEqual(['People']);
		expect(currentTabs('/settings')).toEqual([]);
	});

	it('keeps Circles and the map under People in the sidebar, Settings apart', () => {
		expect(nav.map((item) => item.href)).toEqual(['/', '/contacts']);
		expect(peopleViews.map((item) => item.href)).toEqual(['/circles', '/graph']);
		expect(settings.href).toBe('/settings');
	});

	it('marks exactly one sidebar entry active per path, nested paths included', () => {
		const active = (path: string) =>
			[...nav, ...peopleViews, coming, ...work, settings]
				.filter((item) => item.match(path))
				.map((item) => item.href);
		expect(active('/')).toEqual(['/']);
		expect(active('/gifts/several')).toEqual(['/gifts']);
		expect(active('/plans')).toEqual(['/plans']);
		expect(active('/coming')).toEqual(['/coming']);
		expect(active('/contacts/abc/journal')).toEqual(['/contacts']);
		expect(active('/circles/abc')).toEqual(['/circles']);
		expect(active('/graph')).toEqual(['/graph']);
		expect(active('/settings/immich')).toEqual(['/settings']);
		expect(active('/on-this-day')).toEqual([]);
	});
});
