import type { SetAction } from '#lib/assistant/preview.js';
import type { Review, Unwritten } from '#lib/assistant/review.js';
import type { JsonCommand, MomentCapturePayload } from '#lib/commands/commands.js';
import { toStored, type MentionPick } from '#lib/mentions/picks.js';
import type { KeptPhoto } from '#lib/pwa/outbox.js';
import type { Delivery } from '#lib/pwa/outbox-delivery.js';
import { cleared, momentRemoved, undoAnswered } from './composer-reading';
import type {
	ComposerCommand,
	ComposerState,
	ComposerStep,
	MomentWritten,
	RemovalOutcome
} from './composer-state';
import { linkHintHref } from './link-hint';

// With JavaScript a moment always goes through the outbox under one name per draft, so a lost answer is recognised on resend; the name changes only once saved, kept or refused.

/** One row as the saved list names it. */
export interface SetLine {
	action: SetAction | 'moment';
	/** It replaced a value. */
	changes: boolean;
	name: string | null;
	value: string | null;
}

export type SetItems = readonly { command: JsonCommand; expect: string | null }[];

/** The ticked rows as one change set; `keys` and `lines` run beside `items`. */
export interface SetExtras {
	id: string;
	items: SetItems;
	keys: readonly string[];
	lines: readonly SetLine[];
	/** The suggestions the rows came from, to edit again after an undo. */
	review: Review | null;
}

export interface MomentPeople {
	anchorId: string | null;
	subjectIds: readonly string[];
}

/** People recognised in one text; another text names its own. */
export interface PeopleOfText extends MomentPeople {
	body: string;
}

/** *Sort it out*'s additions (docs/dev/02 §2.28.1): the moment's people and the ticked rows. */
export interface SaveExtras extends MomentPeople {
	set: SetExtras;
	/** False when the member unticked the moment: only the rows are saved. */
	moment: boolean;
}

export interface Applying extends SetExtras {
	moment: boolean;
}

export type SetAnswer =
	| { status: 'applied' }
	| { status: 'stale'; items: readonly { index: number; current: string | null }[] }
	| { status: 'refused'; index: number; reason: string }
	/** Nothing is known to be written; `reason` when Stella said one. */
	| { status: 'failed'; reason: string | null };

export interface KeptItem {
	index: number;
	title: string;
}

export type UndoAnswer =
	| { status: 'undone'; kept: readonly KeptItem[] }
	| { status: 'refused'; reason: string }
	| { status: 'failed' };

/** The moment that came with a set; `pending` until it is saved or kept. */
export type ResultMoment =
	| { state: 'pending' }
	/** `written` is null when Stella did not say what the save wrote. */
	| { state: 'saved'; entryId: string; contactId: string; written: MomentWritten | null }
	| { state: 'kept'; commandId: string };

export interface SetResult {
	id: string;
	lines: readonly SetLine[];
	moment: ResultMoment | null;
	/** What was written, put back into the field by an undo. */
	text: string;
	picks: readonly MentionPick[];
	people: MomentPeople;
	review: Review | null;
	/** An undone moment that is still in `contactId`'s journal. */
	momentLeft: { why: 'changed' | 'failed'; contactId: string } | null;
	/** The device's photos sent with the moment. */
	photos: MomentWritten['photos'];
	status: 'saved' | 'undoing' | 'undone';
	/** What an undo left alone. */
	kept: readonly { name: string | null; title: string }[];
	/** Why the last undo did not go through; `''` when Stella said nothing. */
	error: string | null;
}

export type SendEvent =
	/** Save, with the day the form says; `editing` names the kept moment being edited. */
	| {
			type: 'submitted';
			entryDate: string;
			editing: string | null;
			extras?: SaveExtras | undefined;
	  }
	| { type: 'setAnswered'; answer: SetAnswer }
	| { type: 'undoAsked' }
	| { type: 'undoAnswered'; answer: UndoAnswer }
	| { type: 'momentRemoved'; outcome: RemovalOutcome }
	/** The photos are processed; `reachable` is whether Stella answers right now. */
	| { type: 'photosPrepared'; photos: KeptPhoto[]; reachable: boolean }
	| { type: 'keptOnDevice'; nextCommandId: string }
	| { type: 'keepFailed' }
	| { type: 'revised'; saved: boolean; nextCommandId: string }
	/** `inPlace`: the page takes the saved moment itself rather than going back to the stream. */
	| { type: 'answered'; delivery: Delivery; inPlace: boolean; nextCommandId: string }
	/** The save is over, `failed` when something on its way threw. */
	| { type: 'settled'; failed: boolean };

/** What a set says, apart from the names each save gives its commands. */
const signatureOf = (items: SetItems): string =>
	JSON.stringify(
		items.map(({ command, expect }) => [command.type, command.payload, expect] as const)
	);

const only = (state: ComposerState, commands: ComposerCommand[] = []): ComposerStep => ({
	state,
	commands
});

/** What the form says, as the command's payload. */
function payloadOf(state: ComposerState, entryDate: string): MomentCapturePayload {
	return {
		body: toStored(state.body, state.picks).trim(),
		entryDate,
		visibility: state.visibility,
		newPeople: [...state.newPeople],
		...(state.anchorId ? { anchorId: state.anchorId } : {}),
		...(state.subjectIds.length > 0 ? { subjectIds: [...state.subjectIds] } : {}),
		...(state.planId ? { planId: state.planId } : {}),
		...(state.immichTokens.length > 0 ? { immichTokens: [...state.immichTokens] } : {})
	};
}

/** Whom the moment goes to: what Save brought, else what a saved set left behind. */
function peopleOf(state: ComposerState, extras: SaveExtras | undefined): MomentPeople {
	if (extras) return { anchorId: extras.anchorId, subjectIds: extras.subjectIds };
	const read = state.people?.body === state.body ? state.people : null;
	return {
		anchorId: read?.anchorId ?? state.anchorId,
		subjectIds: [...new Set([...(read?.subjectIds ?? []), ...state.subjectIds])]
	};
}

/** Processed once per save, so a save that ends up kept sends the very same photos. */
const prepare = (state: ComposerState): ComposerCommand => ({
	kind: 'preparePhotos',
	files: state.photos
});

function submitted(
	state: ComposerState,
	{ entryDate, editing, extras }: Extract<SendEvent, { type: 'submitted' }>
): ComposerStep {
	// A second press while the first is on its way, or an undo that would take this moment along.
	if (state.sending || state.result?.status === 'undoing') return only(state);
	const people = peopleOf(state, extras);
	const payload = payloadOf({ ...state, ...people }, entryDate);
	const sending = { ...state, sending: payload, error: null };
	if (editing) return only(sending, [{ kind: 'revise', id: editing, payload }]);
	if (extras && extras.set.items.length > 0) {
		const { set, moment } = extras;
		const signature = signatureOf(set.items);
		const id = state.unanswered?.signature === signature ? state.unanswered.id : set.id;
		return only(
			{ ...sending, applying: { ...set, id, moment }, people: { ...people, body: state.body } },
			[{ kind: 'applySet', id, items: set.items }]
		);
	}
	const result = state.result?.moment?.state === 'pending' ? state.result : null; // else the list closes
	return only({ ...sending, result }, [prepare(state)]);
}

function setAnswered(state: ComposerState, answer: SetAnswer): ComposerStep {
	const set = state.applying;
	if (!set) return only(state);
	const done = { ...state, applying: null };
	switch (answer.status) {
		case 'failed': {
			const error: ComposerState['error'] =
				answer.reason === null
					? { kind: 'saveFailed' }
					: { kind: 'refused', reason: answer.reason };
			const unanswered = { id: set.id, signature: signatureOf(set.items) };
			return only({ ...done, unanswered, error });
		}
		case 'stale':
		case 'refused': {
			const unwritten: Unwritten =
				answer.status === 'stale'
					? {
							stale: answer.items.map(({ index, current }) => ({
								key: set.keys[index] ?? '',
								current
							})),
							refused: null
						}
					: { stale: [], refused: { key: set.keys[answer.index] ?? '', reason: answer.reason } };
			return only({ ...done, unanswered: null }, [{ kind: 'setUnwritten', unwritten }]);
		}
		case 'applied': {
			const result: SetResult = {
				id: set.id,
				lines: set.lines,
				moment: set.moment ? { state: 'pending' } : null,
				text: state.body,
				picks: state.picks,
				people: state.people ?? { anchorId: null, subjectIds: [] },
				review: set.review,
				momentLeft: null,
				photos: [],
				status: 'saved',
				kept: [],
				error: null
			};
			if (set.moment)
				return only({ ...done, unanswered: null, result }, [
					{ kind: 'setApplied' },
					prepare(state)
				]);
			return only({ ...cleared(done, state.commandId), result }, [
				{ kind: 'setApplied' },
				{ kind: 'onSetSaved', href: null }
			]);
		}
	}
}

const owed = (state: ComposerState): boolean => state.result?.moment?.state === 'pending';

const withMoment = (state: ComposerState, moment: ResultMoment): ComposerState =>
	state.result ? { ...state, result: { ...state.result, moment } } : state;

/** A moment kept on the device; beside a saved set the list stays open, so the page is not told. */
function kept(state: ComposerState, nextCommandId: string): ComposerStep {
	const next = cleared(state, nextCommandId);
	if (!owed(state)) return only(next, [{ kind: 'onKept' }]);
	return only(withMoment(next, { state: 'kept', commandId: state.commandId }), [
		{ kind: 'onSetSaved', href: null }
	]);
}

function answered(state: ComposerState, event: Extract<SendEvent, { type: 'answered' }>) {
	const { delivery } = event;
	if (delivery.status === 'refused') {
		// The text stays in the field, to be corrected and saved as a new moment.
		const error = { kind: 'refused' as const, reason: delivery.reason };
		const commands: ComposerCommand[] = owed(state) ? [{ kind: 'onSetSaved', href: null }] : [];
		return only({ ...state, error, commandId: event.nextCommandId }, commands);
	}
	if (delivery.status === 'kept') return kept(state, event.nextCommandId);
	const next = cleared(state, event.nextCommandId);
	// Back to the stream, offering to link the first two people in it (§2.22.1).
	const { entryId, linkSuggestion, anchorContactId, writtenDigest } = delivery.result as {
		entryId: string;
		writtenDigest?: string;
		anchorContactId: string;
		linkSuggestion: [string, string] | null;
	};
	if (owed(state)) {
		const saved: ResultMoment = {
			state: 'saved',
			entryId,
			contactId: anchorContactId,
			written:
				writtenDigest === undefined
					? null
					: {
							digest: writtenDigest,
							photos: state.result?.photos ?? [],
							immichTokens: state.sending?.immichTokens ?? []
						}
		};
		return only(withMoment(next, saved), [
			{ kind: 'onSetSaved', href: linkHintHref(linkSuggestion) }
		]);
	}
	if (event.inPlace) return only(next, [{ kind: 'onSaved' }]);
	return only(next, [{ kind: 'backToStream', href: linkHintHref(linkSuggestion), entryId }]);
}

export function sendingAfter(state: ComposerState, event: SendEvent): ComposerStep {
	switch (event.type) {
		case 'submitted':
			return submitted(state, event);
		case 'setAnswered':
			return setAnswered(state, event.answer);
		case 'undoAsked': {
			const { result } = state;
			if (result?.status !== 'saved' || state.sending) return only(state);
			return only({ ...state, result: { ...result, status: 'undoing', error: null } }, [
				{ kind: 'undoSet', id: result.id }
			]);
		}
		case 'undoAnswered':
			return undoAnswered(state, event.answer);
		case 'momentRemoved':
			return momentRemoved(state, event.outcome);
		case 'photosPrepared': {
			if (!state.sending) return only(state);
			const command = { id: state.commandId, payload: state.sending, photos: event.photos };
			const photos = event.photos.map(({ image, width, height }) => ({
				sizeBytes: image.size,
				width,
				height
			}));
			const result = owed(state) ? state.result && { ...state.result, photos } : state.result;
			return only({ ...state, result }, [
				{ kind: event.reachable ? 'submit' : 'keep', ...command }
			]);
		}
		case 'keptOnDevice':
			return kept(state, event.nextCommandId);
		case 'keepFailed':
			// The text stays in the field: nothing is half-saved.
			return only(
				{ ...state, error: { kind: 'couldNotKeep' } },
				owed(state) ? [{ kind: 'onSetSaved', href: null }] : []
			);
		case 'revised':
			if (!event.saved) return only({ ...state, error: { kind: 'alreadySending' } });
			return only(cleared(state, event.nextCommandId), [{ kind: 'onEditDone' }]);
		case 'answered':
			return answered(state, event);
		case 'settled':
			return only({
				...state,
				sending: null,
				applying: null,
				error: event.failed ? { kind: 'saveFailed' } : state.error
			});
	}
}
