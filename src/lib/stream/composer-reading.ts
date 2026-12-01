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
import type { ComposerCandidate, ComposerState, PickerRow } from './composer-state';

/*
 * What the composer's state reads as (docs/dev/02 §2.22.1): whom the @-list may offer, its rows,
 * the people the text references — the way the server will read it — and whether it can be
 * saved. Pure; `MomentComposer` derives each of these from its state.
 */

export interface ComposerPeople {
	/** Whom the moment's audience may see, without the person whose page it is. */
	audience: readonly ComposerCandidate[];
	/** The people the moment creates, under their placeholder ids. */
	created: readonly MentionCandidate[];
	known: readonly MentionCandidate[];
}

export function composerPeople(
	state: Pick<ComposerState, 'anchorId' | 'visibility' | 'newPeople'>,
	candidates: readonly ComposerCandidate[]
): ComposerPeople {
	const audience = allowedForAudience(
		[...pickableBeside(candidates, state.anchorId)],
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

/**
 * Why Save is off, in the order the writer meets it: a moment on its way, no words yet, a
 * namesake left open, nobody to file it under — the page's own person or an @mention.
 */
export type SaveBlock = 'sending' | 'noText' | 'unclear' | 'unfitSubject' | 'noPerson';

/** The line beside a disabled Save; a namesake and a moment on its way have their own words. */
export type SaveHint = 'writeWhatHappened' | 'unfitSubject' | 'mentionSomeone';

export interface ComposerReading {
	/** For the "goes to …'s journal" line: picks by id, anything typed by name. */
	referenced: MentionCandidate[];
	/** A namesake nobody picked, as a question rather than a guess. */
	unclear: UnclearHandle<MentionCandidate>[];
	blocked: SaveBlock | null;
	canSave: boolean;
	/** Only once something is typed or a photo added: an empty field needs no telling. */
	saveHint: SaveHint | null;
	/** A chip the moment's audience may not name, by name: a private person in a shared one. */
	unfitSubject: string | null;
}

export function composerReading(
	state: Pick<ComposerState, 'body' | 'picks' | 'anchorId' | 'sending' | 'photos' | 'immichTokens'>,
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
						: state.anchorId === null && referenced.length === 0
							? 'noPerson'
							: null;
	const started = hasText || state.photos.length + state.immichTokens.length > 0;
	const saveHint: SaveHint | null = !started
		? null
		: blocked === 'noText'
			? 'writeWhatHappened'
			: blocked === 'unfitSubject'
				? 'unfitSubject'
				: blocked === 'noPerson'
					? 'mentionSomeone'
					: null;
	return {
		referenced,
		unclear,
		blocked,
		canSave: blocked === null,
		saveHint,
		unfitSubject: unfit[0]?.displayName ?? null
	};
}

/** What is typed, in the form it is stored and started from again. */
export function draftOf(
	state: Pick<
		ComposerState,
		'body' | 'picks' | 'visibility' | 'newPeople' | 'subjectIds' | 'planId' | 'startDay'
	>
): MomentDraft {
	return {
		body: toStored(state.body, state.picks),
		visibility: state.visibility,
		newPeople: [...state.newPeople],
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
		subjectIds: [],
		planId: null,
		startDay: null,
		fresh: state.fresh + 1,
		commandId: nextCommandId,
		spinOffs: []
	};
}
