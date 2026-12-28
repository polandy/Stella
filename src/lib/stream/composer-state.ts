import type { MomentCapturePayload, MomentNewPerson } from '#lib/commands/commands.js';
import type { LibraryPhoto } from '#lib/immich/library.js';
import { pickedTokens } from '#lib/immich/library-pick.js';
import type { MentionAudience } from '#lib/mentions/audience.js';
import type { MentionCandidate } from '#lib/mentions/mentions.js';
import { handleFor, type ActiveHandle } from '#lib/mentions/picker.js';
import type { Unwritten } from '#lib/assistant/review.js';
import { newPeopleAsCandidates, toEditable, type MentionPick } from '#lib/mentions/picks.js';
import type { Distinguishable } from '#lib/people/namesakes.js';
import type { MomentDraft } from '#lib/people/story-forms.js';
import type { KeptPhoto } from '#lib/pwa/outbox.js';
import { cleared, draftOf } from './composer-reading';
import {
	sendingAfter,
	type Applying,
	type PeopleOfText,
	type SendEvent,
	type SetResult,
	type SetItems
} from './composer-send';
import { addCreated, chosen, only, withPicker, withText } from './composer-mentions';
import { subjectsAdded } from './composer-subjects';

// Pure composer state; `MomentComposer` carries out the commands each event returns, as focus, photos, the outbox and `goto` touch the page or network.

/** Somebody the author may mention, with what tells namesakes apart. */
export interface ComposerCandidate extends MentionCandidate, Distinguishable {
	firstName: string | null;
	lastName: string | null;
	visibility: MentionAudience;
	avatarPhotoId: string | null;
}

/** Somebody being created from the picker; open, it stands in for the list. */
export interface Creating {
	firstName: string;
	lastName: string;
	description: string;
	at: ActiveHandle;
	caret: number;
}

export type RemovalOutcome = 'removed' | 'changed' | 'failed';

/** What the moment's save put into the journal, which alone an undo may take away. */
export interface MomentWritten {
	digest: string;
	photos: readonly { sizeBytes: number; width: number; height: number }[];
	immichTokens: readonly string[];
}

/** Why the last save did not go through; the component words it. */
export type ComposerError =
	| { kind: 'couldNotKeep' }
	| { kind: 'alreadySending' }
	| { kind: 'saveFailed' }
	| { kind: 'refused'; reason: string };

export interface ComposerState {
	body: string;
	/** Whom each picked handle in the text stands for. */
	picks: readonly MentionPick[];
	newPeople: readonly (string | MomentNewPerson)[];
	visibility: MentionAudience;
	/** The person whose page the moment is written on: it lands in their journal without an `@`. */
	anchorId: string | null;
	/** The page's own person, who stays in every moment written there; null on Home. */
	pageAnchorId: string | null;
	/** Whom else it is about, beside the anchor (§2.20.3): chips, never preselected. */
	subjectIds: readonly string[];
	/** The outing idea the moment tells of, linked to it once saved (§2.27.8). */
	planId: string | null;
	/** The day the date field starts on instead of today, while this draft lasts. */
	startDay: string | null;
	/** The command this draft will be saved as; a new one after every save. */
	commandId: string;
	/** Bumped after a save to reset day and photos, as `form.reset()` empties the date parts instead of restoring the default day. */
	fresh: number;
	/** Picked on the device; a new pick there replaces them. */
	photos: readonly File[];
	/** Picked from Immich as signed tokens, sent as references (ADR-132); each pick adds to them. */
	immichTokens: readonly string[];
	/** The handle under the caret, while the list is open for it. */
	active: ActiveHandle | null;
	highlighted: number;
	creating: Creating | null;
	/** The moment as Save found it, until the save has settled. */
	sending: MomentCapturePayload | null;
	/** The ticked rows while Stella applies them (§2.28.1). */
	applying: Applying | null;
	/** Whom the moment goes to once its rows are saved, should it have to be saved again. */
	people: PeopleOfText | null;
	/** A set sent without an answer: the same rows go out under the same id. */
	unanswered: { id: string; signature: string } | null;
	/** What the last change set saved, with its undo. */
	result: SetResult | null;
	error: ComposerError | null;
}

export type PickerRow =
	{ kind: 'person'; person: MentionCandidate } | { kind: 'create'; name: string; another: boolean };

export type ComposerEvent =
	/** The field's text changed, the caret where it ended up. */
	| { type: 'typed'; text: string; caret: number }
	/** A click or an arrow key may have entered or left an @-handle. */
	| { type: 'caretMoved'; caret: number }
	| { type: 'pickerClosed' }
	| { type: 'highlighted'; index: number }
	| { type: 'highlightMoved'; by: 1 | -1; rows: number }
	/** `audience`: whom the list could offer, for a namesake of somebody being created. */
	| { type: 'rowChosen'; row: PickerRow; caret: number; audience: readonly ComposerCandidate[] }
	| { type: 'createEdited'; field: 'firstName' | 'lastName' | 'description'; value: string }
	/** `key`: the new person's name until Stella has them. */
	| { type: 'createAdded'; key: string }
	| { type: 'createCancelled' }
	| { type: 'visibilitySet'; visibility: MentionAudience }
	/** A home's offer or *＋ Person*; `anchorId` is whom the moment goes to now. */
	| { type: 'subjectsAdded'; ids: readonly string[]; anchorId: string | null }
	/** A suggested chip or *＋ Person* while no @ names anybody. */
	| { type: 'aboutChosen'; id: string }
	| { type: 'aboutRemoved'; id: string }
	| { type: 'photosPicked'; files: readonly File[] }
	| { type: 'immichPhotosAdded'; photos: readonly LibraryPhoto[] }
	| { type: 'photosRemoved' }
	| { type: 'cancelled'; nextCommandId: string }
	/** *Write something else*, or back to the suggestion. */
	| { type: 'resultDismissed' }
	| SendEvent;

/** What the component carries out after an event, in order. */
export type ComposerCommand =
	/** Focus the field, with the caret at `caret` when it is a number. */
	| { kind: 'focusText'; caret: number | null }
	| { kind: 'focusCreate' }
	/** Downscale and strip the photos; answered by `photosPrepared`. */
	| { kind: 'preparePhotos'; files: readonly File[] }
	/** Keep the moment in the outbox; answered by `keptOnDevice` or `keepFailed`. */
	| { kind: 'keep'; id: string; payload: MomentCapturePayload; photos: KeptPhoto[] }
	/** Send it through the outbox; answered by `answered`. */
	| { kind: 'submit'; id: string; payload: MomentCapturePayload; photos: KeptPhoto[] }
	/** Save an edit into the kept moment `id`; answered by `revised`. */
	| { kind: 'revise'; id: string; payload: MomentCapturePayload }
	/** Apply the ticked rows together; answered by `setAnswered`. */
	| { kind: 'applySet'; id: string; items: SetItems }
	/** The set is written: the proposals are done with. */
	| { kind: 'setApplied' }
	/** Nothing of the set was written: tell the rows. */
	| { kind: 'setUnwritten'; unwritten: Unwritten }
	/** Records changed: show them, and `href`'s link hint when there is one. */
	| { kind: 'onSetSaved'; href: string | null }
	/** Take the set back; answered by `undoAnswered`. */
	| { kind: 'undoSet'; id: string }
	/** The set is back: take the moment it made too; answered by `momentRemoved`. */
	| { kind: 'removeMoment'; entryId: string; contactId: string; written: MomentWritten }
	| { kind: 'discardKept'; id: string }
	/** Home again, `entryId` naming the journal entry the moment landed in. */
	| { kind: 'backToStream'; href: string; entryId: string }
	| { kind: 'onSaved' }
	| { kind: 'onKept' }
	| { kind: 'onEditDone' }
	| { kind: 'onCancel'; draft: MomentDraft };

export interface ComposerStep {
	state: ComposerState;
	commands: ComposerCommand[];
}

export interface ComposerOpening {
	candidates: readonly ComposerCandidate[];
	/** A moment kept on this device, open for editing before it is sent. */
	kept: MomentCapturePayload | null;
	/** A draft the page held while the spot showed another form. */
	held: MomentDraft | null;
	/** Body to start from without either: after a failed submit, or a person to write about. */
	draft: string | null;
	anchorId: string | null;
	commandId: string;
}

/** A kept moment and a draft are stored text: picked people come back as picks. */
export function composerAtOpen(at: ComposerOpening): ComposerState {
	const startFrom = at.kept ?? at.held;
	const newPeople = startFrom ? [...startFrom.newPeople] : [];
	const people = [...at.candidates, ...newPeopleAsCandidates(newPeople)];
	const start = toEditable(startFrom?.body ?? at.draft ?? '', (id) => {
		const person = people.find((c) => c.id === id);
		return person ? handleFor(person) : null;
	});
	return {
		body: start.text,
		picks: start.picks,
		newPeople,
		visibility: startFrom?.visibility ?? 'shared',
		// A kept moment written on a person's page stays theirs, wherever it is opened again.
		anchorId: at.anchorId ?? startFrom?.anchorId ?? null,
		pageAnchorId: at.anchorId,
		subjectIds: startFrom?.subjectIds ?? [],
		planId: startFrom?.planId ?? null,
		startDay: at.held?.entryDate ?? null,
		commandId: at.commandId,
		fresh: 0,
		photos: [],
		immichTokens: at.kept?.immichTokens ?? [],
		active: null,
		highlighted: 0,
		creating: null,
		sending: null,
		applying: null,
		people: null,
		unanswered: null,
		result: null,
		error: null
	};
}

/** The state after `event`, and what the component is to do about it. */
export function composerAfter(state: ComposerState, event: ComposerEvent): ComposerStep {
	switch (event.type) {
		case 'typed':
			return only(withPicker(withText(state, event.text), event.caret));
		case 'caretMoved':
			return only(withPicker(state, event.caret));
		case 'pickerClosed':
			return only({ ...state, active: null });
		case 'highlighted':
			return only({ ...state, highlighted: event.index });
		case 'highlightMoved':
			return only({
				...state,
				highlighted: (state.highlighted + event.by + event.rows) % event.rows
			});
		case 'rowChosen':
			return chosen(state, event.row, event.caret, event.audience);
		case 'createEdited':
			if (!state.creating) return only(state);
			return only({ ...state, creating: { ...state.creating, [event.field]: event.value } });
		case 'createAdded':
			return addCreated(state, event.key);
		case 'createCancelled':
			return only({ ...state, creating: null }, [
				{ kind: 'focusText', caret: state.creating?.caret ?? null }
			]);
		case 'visibilitySet':
			return only({ ...state, visibility: event.visibility });
		case 'subjectsAdded':
			return only({
				...state,
				subjectIds: subjectsAdded(state.subjectIds, event.ids, event.anchorId)
			});
		case 'aboutChosen':
			return only(aboutChosen(state, event.id));
		case 'aboutRemoved':
			return only(aboutRemoved(state, event.id));
		case 'photosPicked':
			return only({ ...state, photos: [...event.files] });
		case 'immichPhotosAdded':
			return only({ ...state, immichTokens: pickedTokens(state.immichTokens, event.photos) });
		case 'photosRemoved':
			return only({ ...state, photos: [], immichTokens: [] }, [{ kind: 'focusText', caret: null }]);
		case 'resultDismissed':
			// An undo still running reports on the list.
			return only(state.result?.status === 'undoing' ? state : { ...state, result: null });
		case 'cancelled':
			return only({ ...cleared(state, event.nextCommandId), result: null }, [
				{ kind: 'onCancel', draft: draftOf(state) }
			]);
		default:
			return sendingAfter(state, event);
	}
}

function aboutChosen(state: ComposerState, id: string): ComposerState {
	const anchorId = state.anchorId ?? id;
	return { ...state, anchorId, subjectIds: subjectsAdded(state.subjectIds, [id], anchorId) };
}

function aboutRemoved(state: ComposerState, id: string): ComposerState {
	if (id === state.pageAnchorId) return state;
	// An undone set's people would otherwise bring the chip back on the next save.
	const read = state.people;
	if (read)
		state = {
			...state,
			people: {
				...read,
				anchorId: read.anchorId === id ? null : read.anchorId,
				subjectIds: read.subjectIds.filter((other) => other !== id)
			}
		};
	if (id !== state.anchorId)
		return { ...state, subjectIds: state.subjectIds.filter((other) => other !== id) };
	const [anchorId = null, ...subjectIds] = state.subjectIds;
	return { ...state, anchorId, subjectIds };
}
