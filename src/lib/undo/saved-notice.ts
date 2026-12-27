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

/** A record added by hand, whose toast names whom it is for. */
export type AddedKind = 'idea' | 'todo' | 'outing';

const ADDED_TEXT = {
	idea: 'undo.saved.idea',
	todo: 'undo.saved.todo',
	outing: 'undo.saved.outing'
} as const satisfies Record<AddedKind, MessageKey>;

export function addedNotice(at: { kind: AddedKind; online: boolean; setId: string | null }): {
	text: (typeof ADDED_TEXT)[AddedKind];
	undo: 'set' | 'disabled' | 'none';
} {
	const { kind, online, setId } = at;
	const undo = setId === null ? 'none' : online ? 'set' : 'disabled';
	return { text: ADDED_TEXT[kind], undo };
}

/** The form field with which a JavaScript form asks its action to answer in place with the set's id. */
export const ANSWER_IN_PLACE = 'stays';

/** The change set an answer names; null where it has none. */
export function setIdOf(answer: unknown): string | null {
	if (typeof answer !== 'object' || answer === null || !('changeSetId' in answer)) return null;
	return typeof answer.changeSetId === 'string' ? answer.changeSetId : null;
}

/** Whether the set's undo took an added record back. */
export function tookRecordBack({
	status,
	kept = []
}: {
	status: string;
	kept?: readonly unknown[];
}): boolean {
	return status === 'undone' && kept.length === 0;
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
