import type { PaletteCommand } from '#lib/ui/palette-registry.js';
import { newTodoPath } from './todos.js';

export const todoPaletteCommands: readonly PaletteCommand[] = [
	{
		id: 'todo',
		label: (t) => t('components.palette.todoFor'),
		icon: 'todo',
		step: 'todo',
		question: (t) => t('components.palette.todoForWhom'),
		personPath: newTodoPath,
		group: 'new'
	},
	{
		id: 'all-todos',
		label: (t) => t('components.palette.allTodos'),
		icon: 'todo',
		href: '/todos',
		group: 'lists',
		finder: true
	}
];
