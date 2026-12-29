import {
	COMMAND_SCHEMA_VERSION,
	type CommandAnswer,
	type CommandPayloads,
	type JsonCommand
} from '../commands/commands';
import { failedAt, restingState, uncounted } from './outbox-failures';

// The outbox (docs/dev/02 §2.18.1) is the only copy of what the member wrote: nothing leaves until applied or discarded, *held* is never sent, *sending* cannot be edited or discarded.

/** How long a send waits before the round ends and its items wait again; a lost network may never answer, and the command id makes a resend safe. */
export const COMMAND_PATIENCE_MS = 10_000;

/** `held` is open in the composer, `refused` has a reason the member can act on, `stuck` failed on Stella's side too often (`outbox-failures.ts`). */
export type OutboxState = 'pending' | 'held' | 'sending' | 'refused' | 'stuck';

/** A photo kept with an entry or a gallery upload, already processed (downscaled, location stripped). */
export interface KeptPhoto {
	/** The photo's own command id, so an upload whose answer was lost is recognised. */
	id: string;
	image: Blob;
	thumb: Blob;
	/** A large group photo's 1600 px view, sent beside its full picture (docs/dev/02 §2.4.2). */
	view?: Blob;
	width: number;
	height: number;
	/** Read from EXIF before the re-encode drops it (docs/dev/02 §2.14); absent on photos kept by an older build. */
	takenAt?: string | null;
	/** For a copy of an Immich photo (docs/dev/02 §2.24.9): the preview's signed token, by which the server dates it; `takenAt` is then not read. */
	immichToken?: string;
}

/** One thing a member added while Stella could not be reached. */
export interface OutboxItem {
	/** The schema version it was written in; an older one is migrated on read, a newer one kept but never sent by this build. */
	schemaVersion: number;
	command: JsonCommand;
	/** Whose it is: a different member signing in on the device never sees or sends it. */
	memberId: string;
	state: OutboxState;
	/** Why Stella refused it, in the member's language; null unless it was refused. */
	reason: string | null;
	/** When it was saved on the device (epoch ms). */
	savedAt: number;
	/** Photos still to be sent, after the item itself. */
	photos: KeptPhoto[];
	/** Who it is about, as named when kept, for showing it off that person's page offline; null for a moment, whose people are in its text. */
	about: string | null;
	/** Stella has the item and only its photos wait; never sent again, and no longer edited here. */
	delivered: boolean;
	/** Sent without a settling answer, so Stella may have it; absent if never sent or kept by an older build. */
	unanswered?: true;
	/** Changed after an unanswered send, keeping its id: an "already had it" answer means the earlier version (`refuseLostEdits`). */
	changedAfterSending?: true;
	/** The command whose entry Stella has from before the edit; the next save takes its place. */
	replaces?: string;
	/** Rounds in which Stella failed on it (`outbox-failures.ts`); absent until the first. */
	attempts?: number;
	/** When the last counted failure was (epoch ms). */
	lastFailedAt?: number;
	/** While *held*: the tab it is open in (`outbox-tabs.ts`); absent when held by an older build. */
	heldBy?: string;
}

/** Append a newly written item. */
export function queue(
	items: readonly OutboxItem[],
	added: {
		command: JsonCommand;
		memberId: string;
		savedAt: number;
		photos?: KeptPhoto[];
		about?: string | null;
		/** Stella applied the command already; only its photos are to be sent. */
		delivered?: boolean;
	}
): OutboxItem[] {
	return [
		...items,
		{
			...added,
			schemaVersion: COMMAND_SCHEMA_VERSION,
			photos: added.photos ?? [],
			about: added.about ?? null,
			state: 'pending',
			reason: null,
			delivered: added.delivered ?? false
		}
	];
}

/** An item holding a command of type `T`. */
export type KeptOf<T extends JsonCommand['type']> = OutboxItem & {
	command: Extract<JsonCommand, { type: T }>;
};

/** Whether `item` holds a command of type `type`. */
export function isKept<T extends JsonCommand['type']>(
	item: OutboxItem,
	type: T
): item is KeptOf<T> {
	return item.command.type === type;
}

/** Take up to `max` pending items, oldest first as a later one may name an earlier one's creation; a newer build's item waits, as this server would drop its fields. */
export function takeBatch(
	items: readonly OutboxItem[],
	memberId: string,
	max: number
): { items: OutboxItem[]; batch: JsonCommand[] } {
	const batch: JsonCommand[] = [];
	const next = items.map((item) => {
		if (
			batch.length >= max ||
			item.memberId !== memberId ||
			item.state !== 'pending' ||
			item.delivered ||
			item.schemaVersion > COMMAND_SCHEMA_VERSION
		) {
			return item;
		}
		batch.push(item.command);
		return { ...item, state: 'sending' as const };
	});
	return { items: next, batch };
}

/** An answer as the device settles it: `storedEarlier` marks the refusal `refuseLostEdits` makes. */
export type SettledAnswer =
	CommandAnswer | { id: string; status: 'refused'; reason: string; storedEarlier: true };

/** Apply Stella's answers: *applied* leaves (or stays delivered with photos), *refused* keeps its reason, *failed* is counted until stuck, *busy* and unanswered wait again. */
export function settle(
	items: readonly OutboxItem[],
	answers: readonly SettledAnswer[],
	now: number
): OutboxItem[] {
	const byId = new Map(answers.map((a) => [a.id, a]));
	const next: OutboxItem[] = [];
	for (const item of items) {
		if (item.state !== 'sending') {
			next.push(item);
			continue;
		}
		const answer = byId.get(item.command.id);
		if (answer?.status === 'applied') {
			if (item.photos.length > 0)
				next.push({ ...uncounted(item), state: 'pending', delivered: true });
			continue;
		}
		if (answer?.status === 'refused')
			next.push({
				...item,
				state: 'refused',
				reason: answer.reason,
				...('storedEarlier' in answer ? { replaces: item.command.id } : {})
			});
		else if (answer?.status === 'failed') next.push(failedAt(item, now));
		else next.push({ ...item, state: 'pending', unanswered: true });
	}
	return next;
}

/** An item edited after an unanswered send that Stella says it already applied is refused with `earlier`, so the edit is not dropped silently. */
export function refuseLostEdits(
	items: readonly OutboxItem[],
	answers: readonly CommandAnswer[],
	earlier: string
): SettledAnswer[] {
	const changed = new Set(
		items
			.filter((item) => item.state === 'sending' && item.changedAfterSending)
			.map((item) => item.command.id)
	);
	return answers.map((answer) =>
		answer.status === 'applied' && answer.repeated && changed.has(answer.id)
			? { id: answer.id, status: 'refused', reason: earlier, storedEarlier: true }
			: answer
	);
}

/** The request never got an answer: everything in flight waits again, and Stella may have it. */
export function unsend(items: readonly OutboxItem[]): OutboxItem[] {
	return items.map((item) =>
		item.state === 'sending' ? { ...item, state: 'pending', unanswered: true } : item
	);
}

/** The send that took `batch` leaves it out before posting: what is not held meanwhile waits again. */
export function putBack(items: readonly OutboxItem[], batch: readonly JsonCommand[]): OutboxItem[] {
	const ids = new Set(batch.map(({ id }) => id));
	return items.map((item) =>
		item.state === 'sending' && ids.has(item.command.id) ? { ...item, state: 'pending' } : item
	);
}

/** Open an item for editing in `tab` so it is not sent; null when on its way or gone. One `unposted` was taken for a send that has not left yet. */
export function hold(
	items: readonly OutboxItem[],
	id: string,
	tab?: string,
	unposted = false
): OutboxItem[] | null {
	const item = items.find((i) => i.command.id === id);
	if (!item || (item.state === 'sending' && !unposted) || item.delivered) return null;
	return items.map((i) =>
		i === item ? { ...i, state: 'held', ...(tab ? { heldBy: tab } : {}) } : i
	);
}

/** Close an edit without saving: the item goes back to where it was. */
export function release(items: readonly OutboxItem[], id: string): OutboxItem[] {
	return items.map((i) => (i.command.id === id && i.state === 'held' ? letGo(i) : i));
}

function letGo({ heldBy: _heldBy, ...item }: OutboxItem): OutboxItem {
	return { ...item, state: restingState(item) };
}

/** Let go of every item whose tab is not among `openTabs`: nobody can finish that edit. */
export function letGoOfClosed(
	items: readonly OutboxItem[],
	openTabs: ReadonlySet<string>
): OutboxItem[] {
	return items.map((i) =>
		i.state === 'held' && !(i.heldBy !== undefined && openTabs.has(i.heldBy)) ? letGo(i) : i
	);
}

/** The tabs that have an item open for editing, each once. */
export function tabsHolding(items: readonly OutboxItem[]): string[] {
	return [...new Set(items.flatMap((i) => (i.state === 'held' && i.heldBy ? [i.heldBy] : [])))];
}

/** Save an edit into a held item; a refused one becomes a new command under `freshId` (naming the version Stella has, if any), others keep their id (marked if maybe received), a stuck one restarts its failure count; null when not held. */
export function revise<T extends JsonCommand['type']>(
	items: readonly OutboxItem[],
	id: string,
	payload: CommandPayloads[T],
	freshId: string
): OutboxItem[] | null {
	const item = items.find((i) => i.command.id === id);
	if (!item || item.state !== 'held') return null;
	const keepsId = item.reason === null;
	const command = {
		...item.command,
		id: keepsId ? item.command.id : freshId,
		payload: item.replaces ? { ...payload, replaces: item.replaces } : payload
	} as JsonCommand;
	const {
		unanswered,
		changedAfterSending,
		attempts: _attempts,
		lastFailedAt: _failedAt,
		heldBy: _heldBy,
		...rest
	} = item;
	const revised: OutboxItem = { ...rest, command, state: 'pending', reason: null };
	if (keepsId && (unanswered || changedAfterSending)) {
		revised.unanswered = true;
		revised.changedAfterSending = true;
	}
	return items.map((i) => (i === item ? revised : i));
}

/** Whether the member can still take it back here: waiting, refused or stuck, not on its way or open. */
export function recallable(item: OutboxItem): boolean {
	return item.state === 'pending' || item.state === 'refused' || item.state === 'stuck';
}

/** The member does not want it any more. Null when it is on its way and cannot be recalled. */
export function discard(items: readonly OutboxItem[], id: string): OutboxItem[] | null {
	const item = items.find((i) => i.command.id === id);
	if (!item || item.state === 'sending') return null;
	return items.filter((i) => i !== item);
}

/** Discard all of `memberId`'s recallable items at sign-out; what is on its way cannot be. */
export function discardAllOf(items: readonly OutboxItem[], memberId: string): OutboxItem[] {
	return items.filter((i) => i.memberId !== memberId || i.state === 'sending');
}

/** After a restart, *sending* items go back to waiting, as do *held* ones not open in one of `openTabs`; a resend is safe as Stella knows every id. */
export function recover(
	items: readonly OutboxItem[],
	openTabs: ReadonlySet<string> = new Set()
): OutboxItem[] {
	return letGoOfClosed(unsend(items), openTabs);
}
