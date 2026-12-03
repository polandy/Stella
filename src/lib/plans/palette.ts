import type { PaletteCommand } from '#lib/ui/palette-registry.js';
import { newPlanPath } from './plans.js';

export const planPaletteCommands: readonly PaletteCommand[] = [
	{
		id: 'plan',
		label: (t) => t('components.palette.planWith'),
		icon: 'explore',
		step: 'plan',
		question: (t) => t('components.palette.planWithWhom'),
		personPath: newPlanPath,
		group: 'new'
	},
	{
		id: 'all-plans',
		label: (t) => t('plans.allIdeas'),
		icon: 'explore',
		href: '/plans',
		group: 'lists',
		finder: true
	}
];
