import type { PaletteCommand } from './palette-registry.js';

/** The commands no feature owns: capture and adding a person. */
export const corePaletteCommands: readonly PaletteCommand[] = [
	{
		id: 'write',
		label: (t) => t('components.palette.write'),
		icon: 'write',
		href: '/?compose',
		group: 'new'
	},
	{
		id: 'add-person',
		label: (t) => t('components.palette.addPerson'),
		icon: 'add',
		href: '/contacts/new',
		group: 'new'
	}
];
