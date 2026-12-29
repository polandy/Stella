import type { JsonCommand } from '../commands/commands';
import { putBack, type OutboxItem } from './outbox';

// Writes to the outbox; a put back that cannot be written is owed, and goes first with the next one (docs/dev/02 §2.18.1).

type Change = (items: OutboxItem[]) => OutboxItem[];

export interface OutboxWritesDeps {
	/** Changes the stored list in one transaction; rejects when nothing was written. */
	update(change: Change): Promise<OutboxItem[]>;
	read(): Promise<OutboxItem[]>;
	/** A put back could not be written. */
	failed(error: unknown): void;
}

export function outboxWrites({ update, read, failed }: OutboxWritesDeps) {
	/** Taken for a send that never left, and still stored as *sending*. */
	let owed: JsonCommand[] = [];

	async function apply(change: Change): Promise<OutboxItem[]> {
		let back: JsonCommand[] = [];
		try {
			return await update((items) => {
				// Taken over inside the transaction: a later one must not put back what this one takes.
				back = owed;
				owed = [];
				return change(putBack(items, back));
			});
		} catch (error) {
			owed = [...back, ...owed];
			throw error;
		}
	}

	return {
		apply,
		/** Whether another page opened is a reason to send: the store never opened, or a put back is owed. */
		needsSend: (isPickedUp: boolean): boolean => !isPickedUp || owed.length > 0,
		/** The stored list, writing first what is owed; still read when that write fails. */
		async current(): Promise<OutboxItem[]> {
			if (owed.length === 0) return read();
			try {
				return await apply((items) => items);
			} catch (error) {
				failed(error);
				return read();
			}
		},
		/** Puts back what a send left out; the list as written, or null when it is now owed. */
		async putBackUnsent(commands: readonly JsonCommand[]): Promise<OutboxItem[] | null> {
			owed = [...owed, ...commands];
			try {
				return await apply((items) => items);
			} catch (error) {
				failed(error);
				return null;
			}
		}
	};
}
