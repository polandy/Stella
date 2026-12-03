import type { PaletteCommand } from '#lib/ui/palette-registry.js';
import { briefPath } from './sections.js';

export const peoplePaletteCommands: readonly PaletteCommand[] = [
	{
		id: 'brief',
		label: (t) => t('components.palette.briefFor'),
		icon: 'brief',
		step: 'brief',
		question: (t) => t('components.palette.briefForWhom'),
		personPath: briefPath,
		group: 'lists'
	}
];
