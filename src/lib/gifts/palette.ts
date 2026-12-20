import type { PaletteCommand } from '#lib/ui/palette-registry.js';
import { giftIdeaPath } from './card.js';
import { giftGroupPath } from './group-form.js';

export const giftPaletteCommands: readonly PaletteCommand[] = [
	{
		id: 'gift-idea',
		label: (t) => t('components.palette.giftIdea'),
		icon: 'gift',
		step: 'giftIdea',
		question: (t) => t('components.palette.giftIdeaFor'),
		personPath: giftIdeaPath,
		group: 'new'
	},
	{
		id: 'gift-several',
		label: (t) => t('components.palette.giftForSeveral'),
		icon: 'people',
		step: 'giftForSeveral',
		question: (t) => t('components.palette.giftForSeveralFrom'),
		personPath: giftGroupPath,
		group: 'new'
	},
	{
		id: 'gift-ideas',
		label: (t) => t('components.palette.giftIdeas'),
		icon: 'idea',
		href: '/gifts',
		group: 'lists',
		finder: true
	},
	{
		id: 'gift-stock',
		label: (t) => t('components.palette.giftStock'),
		icon: 'stored',
		href: '/gifts/stock',
		group: 'lists',
		finder: true
	},
	{
		id: 'stock-add',
		label: (t) => t('components.palette.stockAdd'),
		icon: 'stored',
		href: '/gifts/stock?add',
		group: 'new'
	}
];
