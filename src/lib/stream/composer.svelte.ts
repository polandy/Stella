import type { Unwritten } from '#lib/assistant/review.js';
import type { MomentWritten, RemovalOutcome } from './composer-state';
import { issueCommand } from '#lib/commands/issue.svelte.js';
import { processImage } from '#lib/media/process-image.js';
import type { MomentDraft } from '#lib/people/story-forms.js';
import type { KeptPhoto } from '#lib/pwa/outbox.js';
import { outbox } from '#lib/pwa/outbox.svelte.js';
import { reachability } from '#lib/pwa/reachability.svelte.js';
import { untrack } from 'svelte';
import { HandOver } from './left-composer';
import { ulid } from 'ulid';
import {
	composerAfter,
	type ComposerCommand,
	type ComposerEvent,
	type ComposerState
} from './composer-state';
import type { SetAnswer, SetItems, UndoAnswer } from './composer-send';

/** What the composer on the page does when a step asks for it. */
export interface ComposerHost {
	focusText(caret: number | null): Promise<void>;
	focusCreate(): Promise<void>;
	/** Home to the stream, then point to the moment that landed in `entryId`. */
	backToStream(href: string, entryId: string): Promise<void>;
	/** Whether a save stays on this page (an `onSaved` is given) rather than going home. */
	savesInPlace(): boolean;
	onSaved(): void;
	applySet(id: string, items: SetItems): Promise<SetAnswer>;
	undoSet(id: string): Promise<UndoAnswer>;
	setApplied(): void;
	setUnwritten(unwritten: Unwritten): void;
	onSetSaved(href: string | null): Promise<void>;
	removeMoment(entryId: string, contactId: string, written: MomentWritten): Promise<RemovalOutcome>;
	/** A moment kept beside an undone set; `gone` is false when it is already on its way. */
	keptDiscarded(gone: boolean): void;
	onKept(): void;
	onEditDone(): void;
	onCancel(draft: MomentDraft): void;
}

export class ComposerController {
	// Raw, read through one derived per field, so an event re-runs only what reads the changed field.
	state: ComposerState;
	readonly #host: ComposerHost;
	readonly undo = new HandOver(() => untrack(() => this.state));

	/** `from`: the undo the composer this one replaces left running. */
	constructor(start: ComposerState, host: ComposerHost, from: HandOver | null = null) {
		this.state = $state.raw(from ? from.handOver(start, (e) => this.dispatch(e)) : start);
		this.#host = host;
	}

	/** Moves the state on, then carries out what it asks for; settles once all of it has. */
	dispatch = async (event: ComposerEvent): Promise<void> => {
		const forwarded = this.undo.forward(event);
		if (forwarded) return forwarded;
		// Untracked: the effect must not depend on the state it writes or what a command reads.
		const step = composerAfter(
			untrack(() => this.state),
			event
		);
		this.state = step.state;
		await Promise.all(untrack(() => step.commands.map((c) => this.#carryOut(c))));
	};

	async #carryOut(command: ComposerCommand): Promise<void> {
		const host = this.#host;
		switch (command.kind) {
			case 'focusText':
				return host.focusText(command.caret);
			case 'focusCreate':
				return host.focusCreate();
			case 'preparePhotos': {
				const prepared = await preparePhotos(command.files);
				return this.dispatch({
					type: 'photosPrepared',
					photos: prepared,
					reachable: reachability.reachable
				});
			}
			case 'keep':
				// Keep the moment, and its photos, on this device until Stella answers again.
				try {
					await outbox.add(
						issueCommand({
							id: command.id,
							type: 'moment.capture',
							payload: command.payload
						}),
						command.photos
					);
					await this.dispatch({ type: 'keptOnDevice', nextCommandId: ulid() });
				} catch {
					await this.dispatch({ type: 'keepFailed' });
				}
				return;
			case 'submit': {
				const delivery = await outbox.submit(
					issueCommand({
						id: command.id,
						type: 'moment.capture',
						payload: command.payload
					}),
					command.photos
				);
				return this.dispatch({
					type: 'answered',
					delivery,
					inPlace: host.savesInPlace(),
					nextCommandId: ulid()
				});
			}
			case 'revise': {
				const saved = await outbox.revise(command.id, command.payload, ulid());
				return this.dispatch({ type: 'revised', saved, nextCommandId: ulid() });
			}
			case 'applySet':
				return this.dispatch({
					type: 'setAnswered',
					answer: await host.applySet(command.id, command.items)
				});
			case 'setApplied':
				return host.setApplied();
			case 'setUnwritten':
				return host.setUnwritten(command.unwritten);
			case 'onSetSaved':
				return host.onSetSaved(command.href);
			case 'undoSet':
				return this.dispatch({ type: 'undoAnswered', answer: await host.undoSet(command.id) });
			case 'removeMoment':
				return this.dispatch({
					type: 'momentRemoved',
					outcome: await host.removeMoment(command.entryId, command.contactId, command.written)
				});
			case 'discardKept':
				return host.keptDiscarded(await outbox.discard(command.id));
			case 'backToStream':
				return host.backToStream(command.href, command.entryId);
			case 'onSaved':
				return host.onSaved();
			case 'onKept':
				return host.onKept();
			case 'onEditDone':
				return host.onEditDone();
			case 'onCancel':
				return host.onCancel(command.draft);
		}
	}
}

/** Processed in the browser (downscaled, location stripped), named once per save so a kept save resends the same photos under the same names. */
async function preparePhotos(files: readonly File[]): Promise<KeptPhoto[]> {
	const prepared: KeptPhoto[] = [];
	for (const file of files) {
		const { image, thumb, width, height, takenAt } = await processImage(file);
		prepared.push({ id: ulid(), image, thumb, width, height, takenAt });
	}
	return prepared;
}
