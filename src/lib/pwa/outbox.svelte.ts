import { MAX_COMMAND_BATCH, type CommandPayloads, type JsonCommand } from '../commands/commands';
import { EditFirst } from './edit-first';
import {
	discard,
	discardAllOf,
	hold,
	letGoOfClosed,
	putBack,
	queue,
	recover,
	refuseLostEdits,
	release,
	revise,
	settle,
	tabsHolding,
	takeBatch,
	unsend,
	type KeptPhoto,
	type OutboxItem,
	type SettledAnswer
} from './outbox';
import { deliveryFor, deliveryLeftOver, type Delivery } from './outbox-delivery';
import { settlePhoto, takePhoto, type PhotoUpload } from './outbox-photos';
import { readOutbox, updateOutbox } from './outbox-store';
import { claimTab, openTabs, tabClosed } from './outbox-tabs';
import { postCommands, postPhoto } from './outbox-wire';
import { pickUpOnce } from './pick-up';
import { checkStanding } from './reachability.svelte';
import { sendRounds } from './send-rounds';
import { ulid } from 'ulid';

// Sent on open, on reconnect, on tab return and after a save, never on a timer; an unanswered send is rolled back, ids make a retry safe, and a watched save stays out of `mine`.

/** Refusals the device words itself, since Stella's answer does not carry a reason for them. */
export interface OutboxReasons {
	/** A photo over the server's request cap. */
	photoTooLarge: string;
	/** An edit Stella never read, because it already had the earlier version (`refuseLostEdits`). */
	earlierVersion: string;
}

/** What this device holds, whoever's it is; the page only ever shows `mine`. */
let items = $state<OutboxItem[]>([]);
let memberId = $state<string | null>(null);
let whenApplied: () => void = () => {};
/** The reasons this device gives itself for a refusal, in the member's language. */
let reasons: OutboxReasons = { photoTooLarge: '', earlierVersion: '' };

/** This tab, as the items it has open for editing name it. */
const TAB = ulid();
let claimed: Promise<void> | null = null;

/** The tabs open now, this one among them; it alone is known if the browser refuses its locks. */
async function tabsOpenNow(): Promise<Set<string>> {
	try {
		await (claimed ??= claimTab(navigator.locks, TAB));
		return (await openTabs(navigator.locks)).add(TAB);
	} catch (error) {
		console.error('Could not tell the open tabs:', error);
		return new Set([TAB]);
	}
}

/** Sorts out what a closed app left, before anything is sent, or it would take back what is on its way; a store that did not open is asked again at the next send, refresh or page opened. */
let pickUp = pickUpOnce(sortOutLeftovers);
let isPickedUp = false;
async function sortOutLeftovers(): Promise<void> {
	const open = await tabsOpenNow();
	await apply((list) => recover(list, open));
	isPickedUp = true;
	awaitHolders();
}

/** The tabs whose closing is waited for. */
const awaited = new Set<string>();

/** Take over from each other tab with an item open, once it closes; without locks none can be waited for. */
function awaitHolders(): void {
	if (!navigator.locks) return;
	for (const tab of tabsHolding(items)) {
		if (tab === TAB || awaited.has(tab)) continue;
		awaited.add(tab);
		void takeOverFrom(tab);
	}
}

/** Once `tab` closes, what it had open for editing goes back to waiting and is sent. */
async function takeOverFrom(tab: string): Promise<void> {
	await tabClosed(navigator.locks, tab);
	await apply((list) =>
		letGoOfClosed(list, new Set(tabsHolding(list).filter((holder) => holder !== tab)))
	);
	await outbox.send();
}

/** Saves being watched, by command id: who to tell, and Stella's result once it applied. */
const watchers = new Map<
	string,
	{ tell: (delivery: Delivery) => void; applied: { result: unknown } | null }
>();
/** The watched ids, as state, so `mine` leaves them out. */
let watched = $state<string[]>([]);

/** Tell whoever watches `id` what became of it, and stop watching. */
function tell(id: string, delivery: Delivery): void {
	const watcher = watchers.get(id);
	if (!watcher) return;
	watchers.delete(id);
	watched = watched.filter((w) => w !== id);
	watcher.tell(delivery);
}

/** Change the stored list with `change` and mirror the result. */
async function apply(change: (list: OutboxItem[]) => OutboxItem[]): Promise<void> {
	items = await updateOutbox(change);
}

/** Change the stored list with a step that may refuse (null); true when it did not, and a refusal leaves the list as it was. */
async function attempt(step: (list: OutboxItem[]) => OutboxItem[] | null): Promise<boolean> {
	let done = false;
	await apply((list) => {
		const next = step(list);
		done = next !== null;
		return next ?? list;
	});
	return done;
}

const editFirst = new EditFirst();

export const outbox = {
	/** This member's items, oldest first. */
	get mine(): OutboxItem[] {
		return items.filter((item) => item.memberId === memberId && !watched.includes(item.command.id));
	},

	/** Pick up where a closed app left off, then send; `onApplied` runs whenever Stella took something. */
	async start(member: string, onApplied: () => void, refusals: OutboxReasons): Promise<void> {
		memberId = member;
		whenApplied = onApplied;
		reasons = refusals;
		isPickedUp = false;
		pickUp = pickUpOnce(sortOutLeftovers);
		await pickUp();
		await outbox.send();
	},

	/** Another page was opened: a store that did not open so far is asked again, and what it holds shows and is sent. */
	async pageOpened(): Promise<void> {
		if (!isPickedUp) await outbox.send();
	},

	/** Read the list again — another tab on this device may have changed it. */
	async refresh(): Promise<void> {
		await pickUp();
		items = await readOutbox();
		awaitHolders();
	},

	/** Keep `command` (and the photos that go with it) until it can be sent, then try at once. */
	async add(
		command: JsonCommand,
		photos: KeptPhoto[] = [],
		about: string | null = null
	): Promise<void> {
		const member = memberId;
		if (!member) throw new Error('The outbox was used before a member signed in.');
		await apply((list) =>
			queue(list, { command, memberId: member, savedAt: Date.now(), photos, about })
		);
		void outbox.send();
	},

	/** Keep several commands in one write, all or none (docs/dev/02 §2.28.1); each is still sent on its own. */
	async addAll(commands: readonly JsonCommand[]): Promise<void> {
		const member = memberId;
		if (!member) throw new Error('The outbox was used before a member signed in.');
		const savedAt = Date.now();
		await apply((list) =>
			commands.reduce(
				(items, command) => queue(items, { command, memberId: member, savedAt }),
				list
			)
		);
		void outbox.send();
	},

	/** Save `command` in reach and wait for the outcome; kept first so a cut-off save is never lost (`onQueued`), and a refused one leaves the device. `delivered`: a form action applied it, only its photos go. */
	async submit(
		command: JsonCommand,
		photos: KeptPhoto[] = [],
		about: string | null = null,
		onQueued: () => void = () => {},
		delivered = false
	): Promise<Delivery> {
		const member = memberId;
		if (!member) throw new Error('The outbox was used before a member signed in.');
		watched = [...watched, command.id];
		const item = { command, memberId: member, savedAt: Date.now(), photos, about, delivered };
		await apply((list) => queue(list, item));
		onQueued();
		// Watched from here on only: a round ending while it was being queued must not report on it.
		const delivery = new Promise<Delivery>((resolve) =>
			watchers.set(command.id, { tell: resolve, applied: null })
		);
		void outbox.send();
		return delivery;
	},

	/** Open an item for editing; false when it is already on its way. */
	hold: (id: string): Promise<boolean> =>
		editFirst.open(id, (isUnposted) => attempt((list) => hold(list, id, TAB, isUnposted()))),

	/** Close an edit without saving. */
	release: (id: string): Promise<void> => apply((list) => release(list, id)),

	/** An edit is left, for another page or another item: close it without saving, and send, as a chance may have passed meanwhile. */
	async leave(id: string): Promise<void> {
		// Shown only after the send this starts: in between, its *Edit* would vanish under the finger.
		await updateOutbox((list) => release(list, id));
		await outbox.send();
		await outbox.refresh();
	},

	/** `opened` takes the form over from `before`, which is left; one reopened on itself stays open. */
	async leaveFor(opened: OutboxItem, before: OutboxItem | null): Promise<void> {
		if (before && before.command.id !== opened.command.id) await outbox.leave(before.command.id);
	},

	/** Save an edit and try to send it. `freshId` names it anew if it had been refused. */
	async revise<T extends JsonCommand['type']>(
		id: string,
		payload: CommandPayloads[T],
		freshId: string
	): Promise<boolean> {
		const done = await attempt((list) => revise(list, id, payload, freshId));
		if (done) void outbox.send();
		return done;
	},

	/** Throw away everything of this member's that can still be recalled (sign-out). */
	async discardMine(): Promise<void> {
		const member = memberId;
		if (member) await apply((list) => discardAllOf(list, member));
	},

	/** Throw an item away; false when it is on its way and cannot be recalled. */
	discard: (id: string): Promise<boolean> => attempt((list) => discard(list, id)),

	/** Send batch by batch, then photos of items Stella has, until nothing waits or Stella stops answering. */
	async send(): Promise<void> {
		if (memberId) await sendInRounds();
	}
};

const sendInRounds = sendRounds({
	async round() {
		const member = memberId;
		if (!member) return;
		await pickUp();
		const isAnswered = await sendCommands(member).finally(() => editFirst.roundOver());
		if (isAnswered) await sendPhotos(member);
	},
	// Whatever is still watched got no answer that settles it: it stays kept on the device.
	roundOver() {
		for (const [id, watcher] of [...watchers]) tell(id, deliveryLeftOver(watcher.applied));
	},
	failed(error) {
		console.error('Could not send the outbox:', error);
	}
});

/** Send queued commands in batches; true when everything that could go went. */
async function sendCommands(member: string): Promise<boolean> {
	for (;;) {
		let batch: JsonCommand[] = [];
		await apply((list) => {
			const taken = takeBatch(list, member, MAX_COMMAND_BATCH);
			batch = taken.batch;
			editFirst.took(batch);
			return taken.items;
		});
		if (batch.length === 0) return true;
		const posted = editFirst.toPost(batch);
		const leftOut = batch.filter((command) => !posted.includes(command));
		if (leftOut.length > 0) await apply((list) => putBack(list, leftOut));
		if (posted.length === 0) continue;

		const answers = await postCommands(member, posted);
		if (!answers) {
			await apply(unsend);
			// The worker never sees a save, so it is told to look why nobody took this one.
			checkStanding();
			return false;
		}
		let answered: SettledAnswer[] = answers;
		await apply((list) => {
			answered = refuseLostEdits(list, answered, reasons.earlierVersion);
			return settle(list, answered, Date.now());
		});
		// Reading the page again first: a form told afterwards may navigate, which must win.
		if (answered.some((a) => a.status === 'applied')) whenApplied();
		for (const answer of answered) await report(answer);
		// Busy or failed means "not now": another round would get the same answer.
		if (answered.some((a) => a.status === 'busy' || a.status === 'failed')) return false;
	}
}

/** Upload the photos of items Stella already has, one at a time. */
async function sendPhotos(member: string): Promise<void> {
	for (;;) {
		let upload: PhotoUpload | null = null;
		await apply((list) => {
			const taken = takePhoto(list, member);
			upload = taken?.upload ?? null;
			return taken?.items ?? list;
		});
		const next = upload as PhotoUpload | null;
		if (!next) return;

		const answer = await postPhoto(member, next, reasons.photoTooLarge);
		await apply((list) => settlePhoto(list, next.parentId, next.photo.id, answer, Date.now()));
		if (answer?.status === 'applied') whenApplied();
		// A refused photo does not undo its entry, which Stella has: it stays kept, with the reason.
		const watcher = watchers.get(next.parentId);
		if (watcher && answer?.status === 'refused')
			tell(next.parentId, deliveryLeftOver(watcher.applied));
		if (
			watcher &&
			answer?.status === 'applied' &&
			!items.some((i) => i.command.id === next.parentId)
		) {
			tell(next.parentId, deliveryLeftOver(watcher.applied));
		}
		if (answer === null) checkStanding();
		if (answer?.status !== 'applied') return;
	}
}

/** Tell a watched save Stella's answer; a refused one leaves the device, as the form still holds the text. */
async function report(answer: SettledAnswer): Promise<void> {
	const watcher = watchers.get(answer.id);
	if (!watcher) return;
	if (answer.status === 'applied') watcher.applied = { result: answer.result };
	const photosLeft = items.some((i) => i.command.id === answer.id && i.photos.length > 0);
	const delivery = deliveryFor(answer, photosLeft);
	if (!delivery) return;
	if (delivery.status === 'refused') await apply((list) => discard(list, answer.id) ?? list);
	tell(answer.id, delivery);
}
