import { isNewPersonId } from '#lib/assistant/people.js';
import type { Unwritten } from '#lib/assistant/review.js';
import type { MomentCapturePayload } from '#lib/commands/commands.js';
import { toStored } from '#lib/mentions/picks.js';
import type { KeptPhoto } from '#lib/pwa/outbox.js';
import type { Delivery } from '#lib/pwa/outbox-delivery.js';
import { cleared, momentRemoved, undoAnswered } from './composer-reading';
import type {
	ComposerCommand,
	ComposerState,
	ComposerStep,
	RemovalOutcome
} from './composer-state';
import { linkHintHref } from './link-hint';
import type {
	SetItems,
	MomentPeople,
	PeopleOfText,
	SaveExtras,
	SetAnswer,
	UndoAnswer,
	ResultMoment,
	SetResult
} from './composer-send-types';

export type * from './composer-send-types';

// With JavaScript a moment always goes through the outbox under one name per draft, so a lost answer is recognised on resend; the name changes only once saved, kept or refused.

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
		items.map(({ command, expect, as }) => [command.type, command.payload, expect, as] as const)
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

/** `people` without those a set has not added (yet), or an undo may take away again. */
function without(people: PeopleOfText | null, ids: (id: string) => boolean): PeopleOfText | null {
	if (!people) return null;
	const { anchorId, subjectIds, body } = people;
	return {
		body,
		anchorId: anchorId && ids(anchorId) ? null : anchorId,
		subjectIds: subjectIds.filter((id) => !ids(id))
	};
}

/** The moment's payload with each new person's key replaced by the id they got. */
function withAdded(
	payload: MomentCapturePayload,
	added: Readonly<Record<string, string>>
): MomentCapturePayload {
	const real = (id: string) => added[id] ?? id;
	const { anchorId, subjectIds } = payload;
	return {
		...payload,
		...(anchorId && { anchorId: real(anchorId) }),
		...(subjectIds && { subjectIds: subjectIds.map(real) })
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
	const unadded = { ...done, people: without(state.people, isNewPersonId) };
	switch (answer.status) {
		case 'failed': {
			const error: ComposerState['error'] =
				answer.reason === null
					? { kind: 'saveFailed' }
					: { kind: 'refused', reason: answer.reason };
			const unanswered = { id: set.id, signature: signatureOf(set.items) };
			return only({ ...unadded, unanswered, error });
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
			return only({ ...unadded, unanswered: null }, [{ kind: 'setUnwritten', unwritten }]);
		}
		case 'applied': {
			const added = answer.added ?? {};
			const sending = state.sending && withAdded(state.sending, added);
			const people: PeopleOfText | null = sending && {
				body: state.body,
				anchorId: sending.anchorId ?? null,
				subjectIds: sending.subjectIds ?? []
			};
			const isAdded = (id: string) => Object.values(added).includes(id);
			const left = without(people, isAdded);
			const result: SetResult = {
				id: set.id,
				lines: set.lines,
				moment: set.moment ? { state: 'pending' } : null,
				text: state.body,
				picks: state.picks,
				people: {
					anchorId: left?.anchorId ?? null,
					subjectIds: left?.subjectIds ?? []
				},
				review: set.review,
				momentLeft: null,
				photos: [],
				status: 'saved',
				kept: [],
				error: null
			};
			if (set.moment)
				return only({ ...done, sending, people, unanswered: null, result }, [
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

/** A person the set added can only go once the moment about them has, so it goes first. */
function undoAsked(state: ComposerState): ComposerStep {
	const { result } = state;
	if (result?.status !== 'saved' || state.sending) return only(state);
	const undoing: SetResult = { ...result, status: 'undoing', error: null };
	const { moment } = result;
	const adds = result.lines.some((line) => line.action === 'contact.add');
	if (adds && moment?.state === 'saved' && moment.written) {
		const { entryId, contactId, written } = moment;
		return only({ ...state, result: { ...undoing, setOwed: true } }, [
			{ kind: 'removeMoment', entryId, contactId, written }
		]);
	}
	return only({ ...state, result: undoing }, [{ kind: 'undoSet', id: result.id }]);
}

function momentGone(state: ComposerState, outcome: RemovalOutcome): ComposerStep {
	const { result } = state;
	if (!result?.setOwed || result.moment?.state !== 'saved') return momentRemoved(state, outcome);
	const undo: ComposerCommand[] = [{ kind: 'undoSet', id: result.id }];
	if (outcome !== 'removed') {
		const momentLeft = { why: outcome, contactId: result.moment.contactId };
		const next: SetResult = { ...result, moment: null, momentLeft, setOwed: false };
		return only({ ...state, result: next }, undo);
	}
	// The text comes back now: the set may yet refuse, and the moment is already gone.
	const back = momentRemoved(state, outcome).state;
	const lines = result.lines.filter((line) => line.action !== 'moment');
	const next: SetResult = { ...result, lines, moment: null, setOwed: false };
	return only({ ...back, result: next }, undo);
}

/** `undoAnswered` knows of no moment taken first, so what stayed of it is carried over. */
function setUndone(state: ComposerState, answer: UndoAnswer): ComposerStep {
	const step = undoAnswered(state, answer);
	const momentLeft = state.result?.momentLeft ?? null;
	const { result } = step.state;
	if (!momentLeft || result?.status !== 'undone') return step;
	return only({ ...step.state, result: { ...result, momentLeft } }, step.commands);
}

export function sendingAfter(state: ComposerState, event: SendEvent): ComposerStep {
	switch (event.type) {
		case 'submitted':
			return submitted(state, event);
		case 'setAnswered':
			return setAnswered(state, event.answer);
		case 'undoAsked':
			return undoAsked(state);
		case 'undoAnswered':
			return setUndone(state, event.answer);
		case 'momentRemoved':
			return momentGone(state, event.outcome);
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
