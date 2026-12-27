import { tick } from 'svelte';
import { invalidateAll } from '$app/navigation';
import type { Translate } from '#lib/i18n/translate.js';
import { journalEntryAnchor } from '#lib/people/sections.js';
import { outbox } from '#lib/pwa/outbox.svelte.js';
import { reachability } from '#lib/pwa/reachability.svelte.js';
import { savedMomentAnchor } from '#lib/stream/saved-moment.js';
import type { Removals } from './context.svelte';
import { savedNotice, tookMomentBack, type SavedWhat } from './saved-notice';
import { postUndoChangeSet } from './undo-change-set.svelte';

/** The moment a toast is about. */
interface Told {
	what: SavedWhat;
	/** The change set that takes it back. */
	setId: string | null;
	/** The journal entry it is in; null while it is kept on the device. */
	entryId: string | null;
	/** The outbox's name for a kept one. */
	commandId?: string;
}

/** After *Undo* the reader stands on the moment's row, in a story or on the journal page. */
export async function focusMoment(entryId: string): Promise<void> {
	await tick();
	const row =
		document.getElementById(savedMomentAnchor(entryId)) ??
		document.getElementById(journalEntryAnchor(entryId));
	row?.focus();
}

/** The one toast after a moment is saved, edited or kept (docs/dev/02 §2.23); `onUndone` runs once it is taken back. */
export function sayMoment(
	{ removals, t }: { removals: Pick<Removals, 'notify'>; t: Translate },
	{ what, setId, entryId, commandId }: Told,
	onUndone: () => Promise<void>
): void {
	const at = () => savedNotice({ what, online: reachability.reachable, setId });
	const { text, undo, show } = at();
	const take = async () =>
		undo === 'outbox'
			? commandId !== undefined && (await outbox.discard(commandId))
			: setId !== null && tookMomentBack(await postUndoChangeSet(setId));
	const takeBack = async () => {
		const isBack = await take();
		removals.notify(t(isBack ? 'undo.done' : 'undo.failed'));
		// A page out of reach has nothing newer to read, and would be replaced by an error.
		if (undo !== 'outbox' && reachability.reachable) await invalidateAll();
		if (isBack) await onUndone();
	};
	removals.notify(t(text), undo === 'none' ? undefined : () => void takeBack(), undefined, {
		link:
			show && entryId
				? { label: t('home.momentSaved.show'), href: `#${savedMomentAnchor(entryId)}` }
				: null,
		canTakeBack: () => at().undo !== 'disabled'
	});
}
