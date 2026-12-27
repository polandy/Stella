import { invalidateAll } from '$app/navigation';
import type { Translate } from '#lib/i18n/translate.js';
import { reachability } from '#lib/pwa/reachability.svelte.js';
import type { Removals } from './context.svelte';
import type { NoticeLink } from './pending-removals';
import { addedNotice, setIdOf, tookRecordBack, type AddedKind } from './saved-notice';
import { postUndoChangeSet } from './undo-change-set.svelte';

/** The one toast after an idea, a to-do or an outing is added (docs/dev/02 §2.23). */
export function sayAdded(
	{ removals, t }: { removals: Pick<Removals, 'notify'>; t: Translate },
	{ kind, name, setId }: { kind: AddedKind; name: string; setId: string | null },
	link: NoticeLink | null = null
): void {
	const at = () => addedNotice({ kind, online: reachability.reachable, setId });
	const { text, undo } = at();
	const takeBack = async () => {
		const isBack = setId !== null && tookRecordBack(await postUndoChangeSet(setId));
		removals.notify(t(isBack ? 'undo.done' : 'undo.failed'));
		// A page out of reach has nothing newer to read, and would be replaced by an error.
		if (reachability.reachable) await invalidateAll();
	};
	removals.notify(
		t(text, { name }),
		undo === 'none' ? undefined : () => void takeBack(),
		undefined,
		{ link, canTakeBack: () => at().undo !== 'disabled' }
	);
}

/** `sayAdded` for the person the record is about, with what the save answered. */
export function sayAddedTo(
	deps: Parameters<typeof sayAdded>[0],
	kind: AddedKind,
	person: { firstName?: string | null; displayName: string },
	answer: unknown,
	link: NoticeLink | null = null
): void {
	const name = person.firstName ?? person.displayName;
	sayAdded(deps, { kind, name, setId: setIdOf(answer) }, link);
}
