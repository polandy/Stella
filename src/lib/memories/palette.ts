import type { PaletteCommand } from '#lib/ui/palette-registry.js';

export const memoryPaletteCommands: readonly PaletteCommand[] = [
	{
		id: 'on-this-day',
		label: (t) => t('memories.title'),
		icon: 'memories',
		href: '/on-this-day',
		group: 'lists',
		finder: true
	}
];
