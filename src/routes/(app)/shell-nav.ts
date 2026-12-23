import type { IconName } from '#lib/components/ui/icons.js';
import type { MessageKey } from '#lib/i18n/translate.js';

// Plain data so the groups are tested without a render (docs/dev/08 §8.5).

export interface NavItem {
	href: string;
	label: MessageKey;
	icon: IconName;
	match: (path: string) => boolean;
}

const under = (prefix: string) => (path: string) => path.startsWith(prefix);

const home: NavItem = { href: '/', label: 'nav.home', icon: 'home', match: (p) => p === '/' };
const people: NavItem = {
	href: '/contacts',
	label: 'nav.people',
	icon: 'people',
	match: under('/contacts')
};

/** The desktop sidebar's first group. */
export const nav: NavItem[] = [home, people];

/** The other two views of People, which the sidebar indents under it. */
export const peopleViews: NavItem[] = [
	{ href: '/circles', label: 'nav.circles', icon: 'circles', match: under('/circles') },
	{ href: '/graph', label: 'nav.graph', icon: 'graph', match: under('/graph') }
];

export const settings: NavItem = {
	href: '/settings',
	label: 'nav.settings',
	icon: 'settings',
	match: under('/settings')
};

/** Heads the desktop sidebar's second group, and is the phone's *Coming up* place. */
export const coming: NavItem = {
	href: '/coming',
	label: 'nav.coming',
	icon: 'calendar',
	match: under('/coming')
};

/** The three lists by kind, which the sidebar indents under it. */
export const work: NavItem[] = [
	{ href: '/todos', label: 'todos.title', icon: 'todo', match: under('/todos') },
	{ href: '/gifts', label: 'gifts.title', icon: 'gift', match: under('/gifts') },
	{ href: '/plans', label: 'plans.title', icon: 'calendar', match: under('/plans') }
];

/** A place on the phone's bar: a link, or the button that opens the palette. */
export type PhoneTab = (NavItem & { kind: 'link' }) | (Omit<NavItem, 'href'> & { kind: 'search' });

const anyOf =
	(...items: NavItem[]) =>
	(path: string) =>
		items.some((item) => item.match(path));

/** Settings is in the phone's top bar, and the pencil takes the middle, between the two pairs. */
export const phoneTabs: PhoneTab[] = [
	{ ...home, kind: 'link' },
	{ ...people, kind: 'link', match: anyOf(people, ...peopleViews) },
	{ ...coming, kind: 'link', match: anyOf(coming, ...work) },
	{ kind: 'search', label: 'nav.search', icon: 'search', match: () => false }
];
