import type { JsonCommand } from '../commands/commands';
import { whilePending } from '../sync/pending';
import type { PendingSink } from '../sync/pending-work';
import type { KeptPhoto } from './outbox';
import type { Delivery } from './outbox-delivery';

// What an adding form's save does with each outcome (docs/dev/04 ADR-076); `keepable.ts` hands it the browser.

export interface Keepable {
	/** The form's fields as the command they stand for, or null when they are not one. */
	toCommand(data: FormData, id: string): JsonCommand | null;
	/** Who it is about, for showing it away from this page — fixed, or read off the form. */
	about: string | ((data: FormData) => string);
	/** The key the form's action returns its error under; a refusal's reason is shown there. */
	errorKey: string;
	/** The photos going with it, processed in the browser; none if omitted, null when they could not be processed and nothing is saved. */
	photos?(data: FormData): Promise<KeptPhoto[] | null>;
	/** The device holds the command and would send it after a reload; followed by one of the outcomes below. */
	onQueued?(): void;
	/** Stella refused `command`, with `reason`: the form already shows it; say more or read the page again. */
	onRefused?(reason: string): void | Promise<void>;
	/** Stella took `command` (the page is already read again): close the form, act on `result`. */
	onApplied(result: unknown, command: JsonCommand): void | Promise<void>;
	/** `command` was kept rather than sent: close the form, say so. */
	onKept(command: JsonCommand): void;
	/** Counts the save while it is on its way, for the shell's activity indicator. */
	pending?: PendingSink;
}

/** The parts of the browser a save needs. */
export interface SaveDeps {
	reachable(): boolean;
	outbox: {
		add(command: JsonCommand, photos: KeptPhoto[], about: string): Promise<void>;
		submit(
			command: JsonCommand,
			photos: KeptPhoto[],
			about: string,
			onQueued?: () => void
		): Promise<Delivery>;
	};
	/** Gives the page `data` as the error its form's action would have returned. */
	showFailure(data: Record<string, unknown>): Promise<void>;
	/** Clears an error an earlier try left on the form, as a successful action would, and reads the page again. */
	showSaved(): Promise<void>;
}

const NOTHING_PENDING: PendingSink = { begin() {}, end() {} };

/** Save `command`, read off the form's `data`: kept when out of reach, else sent and its outcome told to `keep`. */
export async function saveKept(
	keep: Keepable,
	command: JsonCommand,
	data: FormData,
	deps: SaveDeps
): Promise<void> {
	const photos = keep.photos ? await keep.photos(data) : [];
	if (!photos) return;
	const about = typeof keep.about === 'string' ? keep.about : keep.about(data);
	if (!deps.reachable()) {
		await deps.outbox.add(command, photos, about);
		keep.onQueued?.();
		keep.onKept(command);
		return;
	}
	await whilePending(keep.pending ?? NOTHING_PENDING, async () => {
		const delivery = await deps.outbox.submit(command, photos, about, keep.onQueued);
		if (delivery.status === 'refused') {
			// A refused batch also names each refused person, for the form to mark (docs/dev/02 §2.4).
			const refusals = delivery.refusals ? { refusals: delivery.refusals } : {};
			await deps.showFailure({ [keep.errorKey]: delivery.reason, ...refusals });
			await keep.onRefused?.(delivery.reason);
		} else if (delivery.status === 'kept') {
			keep.onKept(command);
		} else {
			await deps.showSaved();
			await keep.onApplied(delivery.result, command);
		}
	});
}
