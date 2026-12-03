import { giftPaletteCommands } from '#lib/gifts/palette.js';
import { memoryPaletteCommands } from '#lib/memories/palette.js';
import { peoplePaletteCommands } from '#lib/people/palette.js';
import { planPaletteCommands } from '#lib/plans/palette.js';
import { todoPaletteCommands } from '#lib/todos/palette.js';
import { askPath } from '#lib/assistant/ask-link.js';
import { corePaletteCommands } from '#lib/ui/palette-core.js';
import { orderedCommands } from '#lib/ui/palette-registry.js';

/** Every feature's commands, the one place that lists the features the palette knows. */
export const PALETTE_COMMANDS = orderedCommands([
	...corePaletteCommands,
	...giftPaletteCommands,
	...todoPaletteCommands,
	...planPaletteCommands,
	...memoryPaletteCommands,
	...peoplePaletteCommands
]);

/** Where a typed question goes when the household has an assistant (docs/dev/02 §2.28.8). */
export const askHref = askPath;
