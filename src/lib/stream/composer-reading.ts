import type { MomentDraft } from '#lib/people/story-forms.js';
import { allowedForAudience } from '#lib/mentions/audience.js';
import {
	createHandleResolver,
	resolveMentions,
	type MentionCandidate
} from '#lib/mentions/mentions.js';
import { pickableBeside, suggest, type ActiveHandle } from '#lib/mentions/picker.js';
import { newPeopleAsCandidates, toStored } from '#lib/mentions/picks.js';
import { unclearHandles, type UnclearHandle } from '#lib/mentions/unclear.js';
import type { PersonContext } from '#lib/people/context.js';
import type { KeptItem, SetAnswer, SetResult, UndoAnswer } from './composer-send';
import type {
	ComposerCandidate,
	ComposerCommand,
	ComposerState,
	ComposerStep,
	PickerRow,
	RemovalOutcome
} from './composer-state';

// The people the text references, read the way the server will read it.

export interface ComposerPeople {
	/** Whom the moment's audience may see, without the person whose page it is. */
	audience: readonly ComposerCandidate[];
	/** The people the moment creates, under their placeholder ids. */
	created: readonly MentionCandidate[];
	known: readonly MentionCandidate[];
}

export function composerPeople(
	state: Pick<ComposerState, 'pageAnchorId' | 'visibility' | 'newPeople'>,
	candidates: readonly ComposerCandidate[]
): ComposerPeople {
	const audience = allowedForAudience(
		[...pickableBeside(candidates, state.pageAnchorId)],
		state.visibility
	);
	const created = newPeopleAsCandidates(state.newPeople);
	return { audience, created, known: [...audience, ...created] };
}

/** The list's rows for the handle under the caret: the people matching it, then a new one. */
export function pickerRows(
	active: ActiveHandle | null,
	known: readonly MentionCandidate[]
): PickerRow[] {
	if (!active) return [];
	const suggestions = suggest(active.query, [...known]);
	return [
		...suggestions.people.map((person) => ({ kind: 'person' as const, person })),
		...(suggestions.create
			? [{ kind: 'create' as const, name: suggestions.create, another: suggestions.createsAnother }]
			: [])
	];
}

/** Why Save is off, in the order the writer meets it. */
export type SaveBlock = 'sending' | 'noText' | 'unclear' | 'unfitSubject' | 'noPerson';

/** The line beside a disabled Save; a namesake and a moment on its way have their own words. */
export type SaveHint = 'writeWhatHappened' | 'unfitSubject';

export interface ComposerReading {
	/** For the "goes to …'s journal" line: picks by id, anything typed by name. */
	referenced: MentionCandidate[];
	/** A namesake nobody picked, as a question rather than a guess. */
	unclear: UnclearHandle<MentionCandidate>[];
	blocked: SaveBlock | null;
	canSave: boolean;
	/** Only the person is missing: Save stays pressable and asks for them. */
	asksAbout: boolean;
	/** Only once something is typed or a photo added: an empty field needs no telling. */
	saveHint: SaveHint | null;
	/** A chip the moment's audience may not name, by name: a private person in a shared one. */
	unfitSubject: string | null;
}

export function composerReading(
	state: Pick<
		ComposerState,
		'body' | 'picks' | 'anchorId' | 'subjectIds' | 'sending' | 'photos' | 'immichTokens'
	>,
	known: readonly MentionCandidate[],
	contexts: ReadonlyMap<string, PersonContext>,
	/** The chips the audience may not name (`subjectsUnfit`). */
	unfit: readonly { displayName: string }[] = []
): ComposerReading {
	const stored = toStored(state.body, state.picks);
	const resolved = resolveMentions(stored, createHandleResolver([...known]));
	const referenced = resolved.ids.flatMap((id) => known.filter((c) => c.id === id));
	const unclear = unclearHandles(stored, known, contexts);
	const hasText = state.body.trim().length > 0;
	const blocked: SaveBlock | null =
		state.sending !== null
			? 'sending'
			: !hasText
				? 'noText'
				: unclear.length > 0
					? 'unclear'
					: unfit.length > 0
						? 'unfitSubject'
						: state.anchorId === null && state.subjectIds.length + referenced.length === 0
							? 'noPerson'
							: null;
	const started = hasText || state.photos.length + state.immichTokens.length > 0;
	const saveHint: SaveHint | null = !started
		? null
		: blocked === 'noText'
			? 'writeWhatHappened'
			: blocked === 'unfitSubject'
				? 'unfitSubject'
				: null;
	return {
		referenced,
		unclear,
		blocked,
		canSave: blocked === null,
		asksAbout: blocked === 'noPerson',
		saveHint,
		unfitSubject: unfit[0]?.displayName ?? null
	};
}

/** Whose journals the line beside Save names: the chosen person, then whom the text mentions. */
export function goesTo<P extends { id: string }>(
	chosen: P | null,
	referenced: readonly P[]
): readonly P[] {
	return chosen ? [chosen, ...referenced.filter((p) => p.id !== chosen.id)] : referenced;
}

/** What is typed, in the form it is stored and started from again. */
export function draftOf(
	state: Pick<
		ComposerState,
		| 'body'
		| 'picks'
		| 'visibility'
		| 'newPeople'
		| 'anchorId'
		| 'pageAnchorId'
		| 'subjectIds'
		| 'planId'
		| 'startDay'
	>
): MomentDraft {
	return {
		body: toStored(state.body, state.picks),
		visibility: state.visibility,
		newPeople: [...state.newPeople],
		...(state.anchorId && !state.pageAnchorId ? { anchorId: state.anchorId } : {}),
		...(state.subjectIds.length > 0 ? { subjectIds: [...state.subjectIds] } : {}),
		...(state.planId ? { planId: state.planId } : {}),
		...(state.startDay ? { entryDate: state.startDay } : {})
	};
}

/** The field emptied for the next moment, under a new name; the share switch stays. */
export function cleared(state: ComposerState, nextCommandId: string): ComposerState {
	return {
		...state,
		body: '',
		picks: [],
		photos: [],
		immichTokens: [],
		newPeople: [],
		anchorId: state.pageAnchorId,
		subjectIds: [],
		planId: null,
		startDay: null,
		fresh: state.fresh + 1,
		commandId: nextCommandId,
		applying: null,
		people: null,
		unanswered: null
	};
}

/** A form action's answer, as far as it is read. */
interface Answered {
	type: string;
	data?: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null;

const isSetAnswer = (value: unknown): value is SetAnswer =>
	isRecord(value) && ['applied', 'stale', 'refused'].includes(String(value['status']));

const isUndone = (value: unknown): value is { kept: KeptItem[] } =>
	isRecord(value) && Array.isArray(value['kept']);

const changeSetError = ({ type, data }: Answered): string | null => {
	const said = type === 'failure' && isRecord(data) ? data['changeSetError'] : null;
	return typeof said === 'string' ? said : null;
};

/** What `?/applyChangeSet` answered. */
export function setAnswerOf(result: Answered): SetAnswer {
	if (result.type === 'success' && isSetAnswer(result.data)) return result.data;
	return { status: 'failed', reason: changeSetError(result) };
}

/** What `?/undoChangeSet` answered. */
export function undoAnswerOf(result: Answered): UndoAnswer {
	if (result.type === 'success' && isUndone(result.data))
		return { status: 'undone', kept: result.data.kept };
	const reason = changeSetError(result);
	return reason === null ? { status: 'failed' } : { status: 'refused', reason };
}

const step = (state: ComposerState, commands: ComposerCommand[]): ComposerStep => ({
	state,
	commands
});

export function undoAnswered(state: ComposerState, answer: UndoAnswer): ComposerStep {
	const { result } = state;
	if (!result) return step(state, []);
	if (answer.status !== 'undone') {
		const error = answer.status === 'refused' ? answer.reason : '';
		return step({ ...state, result: { ...result, status: 'saved', error } }, []);
	}
	const kept = answer.kept.map(({ index, title }) => ({
		name: result.lines[index]?.name ?? null,
		title
	}));
	const { moment } = result;
	const next: SetResult = { ...result, kept, error: null };
	// Only an entry this save made is taken away; the text waits until it is gone.
	if (moment?.state === 'saved' && moment.written) {
		const { entryId, contactId, written } = moment;
		return step({ ...state, result: { ...next, status: 'undoing' } }, [
			{ kind: 'removeMoment', entryId, contactId, written }
		]);
	}
	const momentLeft =
		moment?.state === 'saved' ? { why: 'changed' as const, contactId: moment.contactId } : null;
	const commands: ComposerCommand[] = [{ kind: 'onSetSaved', href: null }];
	if (moment?.state === 'kept') commands.push({ kind: 'discardKept', id: moment.commandId });
	return step(undone(state, { ...next, momentLeft }), commands);
}

/** The text comes back unless something new is being written. */
function undone(state: ComposerState, result: SetResult): ComposerState {
	const restored = state.body.trim()
		? {}
		: {
				body: result.text,
				picks: result.picks,
				people: { ...result.people, body: result.text },
				anchorId: result.about.anchorId ?? state.anchorId,
				subjectIds: result.about.subjectIds
			};
	return { ...state, ...restored, result: { ...result, status: 'undone', moment: null } };
}

export function momentRemoved(state: ComposerState, outcome: RemovalOutcome): ComposerStep {
	const { result } = state;
	if (result?.moment?.state !== 'saved') return step(state, []);
	const momentLeft =
		outcome === 'removed' ? null : { why: outcome, contactId: result.moment.contactId };
	return step(undone(state, { ...result, momentLeft }), [{ kind: 'onSetSaved', href: null }]);
}

/** What the journal's removal answered: it redirects once the entry is gone. */
export function removalOf(answer: { type: string; data?: unknown }): RemovalOutcome {
	if (answer.type === 'redirect' || answer.type === 'success') return 'removed';
	return isRecord(answer.data) && answer.data.kept === true ? 'changed' : 'failed';
}
