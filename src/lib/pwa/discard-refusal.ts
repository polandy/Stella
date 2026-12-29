import type { MessageKey } from '../i18n/translate';
import type { OutboxItem } from './outbox';

/** Why a *Discard* of `id` was refused, told by what the device holds now (docs/dev/02 §2.18.1). */
export function discardRefusal(items: readonly OutboxItem[], id: string): MessageKey {
	return items.some((item) => item.command.id === id)
		? 'home.outbox.discardTooLate'
		: 'home.outbox.discardGone';
}
