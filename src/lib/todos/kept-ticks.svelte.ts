import { isKept, type KeptOf } from '#lib/pwa/outbox.js';
import { outbox } from '#lib/pwa/outbox.svelte.js';

// Every list strikes a tick kept offline through and offers *Undo* until it is sent (docs/dev/02 §2.18).

/** The ticks kept on this device and not sent yet, by to-do (reactive). */
export function keptTicks(): Map<string, KeptOf<'todo.tick'>> {
	return new Map(
		outbox.mine
			.filter((item): item is KeptOf<'todo.tick'> => isKept(item, 'todo.tick'))
			.map((item) => [item.command.payload.todoId, item])
	);
}

/** *Undo* for a kept tick: it is dropped on the device and never sent; `onGone` if too late. */
export function recallKeptTick(commandId: string, onGone: () => void): void {
	void outbox.discard(commandId).then((recalled) => {
		if (!recalled) onGone();
	});
}
