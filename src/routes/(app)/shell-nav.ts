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

/** The desktop sidebar's first group. */
export const nav: NavItem[] = [
	{ href: '/', label: 'nav.home', icon: 'home', match: (p) => p === '/' },
	{ href: '/contacts', label: 'nav.people', icon: 'people', match: under('/contacts') },
	{ href: '/circles', label: 'nav.circles', icon: 'circles', match: under('/circles') },
	{ href: '/graph', label: 'nav.graph', icon: 'graph', match: under('/graph') },
	{ href: '/settings', label: 'nav.settings', icon: 'settings', match: under('/settings') }
];

/** The desktop sidebar's second group; a phone reaches these from Home and the person page. */
export const work: NavItem[] = [
	{ href: '/todos', label: 'todos.title', icon: 'todo', match: under('/todos') },
	{ href: '/gifts', label: 'gifts.title', icon: 'gift', match: under('/gifts') },
	{ href: '/plans', label: 'plans.title', icon: 'calendar', match: under('/plans') }
];

/** Settings moves to the phone's top bar: the pencil takes the tab bar's middle place. */
export const phoneTabs = nav.filter((item) => item.href !== '/settings');
