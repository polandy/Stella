import type { MessageKey } from '#lib/i18n/translate.js';

// What the toast after a moment's save says and offers (docs/dev/02 §2.23); pure, so it is asked again while the toast stands and the connection changes.

/** What happened to the moment. */
export type SavedWhat = 'saved' | 'edited' | 'keptOffline';

export interface SavedNotice {
	text: MessageKey;
	/** `set` runs the change set's undo, `outbox` drops the kept command; `disabled` waits for a connection. */
	undo: 'set' | 'outbox' | 'disabled' | 'none';
	/** *Show*, which leads to the moment's row. */
	show: boolean;
}

const TEXT = {
	saved: 'home.momentSaved',
	edited: 'home.momentChanged',
	keptOffline: 'home.momentKept'
} as const satisfies Record<SavedWhat, MessageKey>;

export function savedNotice(at: {
	what: SavedWhat;
	online: boolean;
	setId: string | null;
}): SavedNotice {
	const { what, online, setId } = at;
	const text = TEXT[what];
	if (what === 'keptOffline') return { text, undo: 'outbox', show: false };
	const undo = setId === null ? 'none' : online ? 'set' : 'disabled';
	return { text, undo, show: what === 'saved' };
}

/** Whether the set's undo took the moment itself back; a person it added who is needed elsewhere may stay. */
export function tookMomentBack(answer: {
	status: string;
	kept?: readonly { type?: string }[];
}): boolean {
	const { status, kept = [] } = answer;
	return (
		status === 'undone' &&
		!kept.some(({ type }) => type === 'moment.capture' || type === 'journal.edit')
	);
}
