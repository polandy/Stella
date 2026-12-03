import type { IconName } from '#lib/components/ui/icons.js';
import type { Translate } from '#lib/i18n/translate.js';

/** The heading an empty palette files a row under (docs/dev/05 §5.4). */
export type PaletteGroup = 'new' | 'lists' | 'people';

/** What the palette is asking: anything (`start`), or whom a command with a step is for. */
export type PaletteStep = string;

export const START: PaletteStep = 'start';

interface PaletteCommandBase {
	id: string;
	label: (t: Translate) => string;
	icon: IconName;
	group: Exclude<PaletteGroup, 'people'>;
	/** Also offered by the home field while it is empty (docs/dev/02 §2.22.1). */
	finder?: boolean;
}

/** A command a feature module contributes; it leads to `href`, or to a second step that asks whom it is for. */
export type PaletteCommand = PaletteCommandBase &
	(
		| { href: string }
		| {
				step: PaletteStep;
				/** The question the second step asks. */
				question: (t: Translate) => string;
				/** Where the chosen person leads. */
				personPath: (contactId: string) => string;
		  }
	);

const GROUP_ORDER: readonly PaletteGroup[] = ['new', 'lists'];

/** The commands in the order shown: a group's together, each feature's in the order it listed them; *Write a moment* stays first. */
export function orderedCommands(commands: readonly PaletteCommand[]): PaletteCommand[] {
	const ids = new Set<string>();
	for (const { id } of commands) {
		if (ids.has(id)) throw new Error(`Two palette commands share the id "${id}".`);
		ids.add(id);
	}
	return [...commands].sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
}
