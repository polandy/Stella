// What the form that adds to the gift stock shows for a code and a picture; pure.

import { readProductCode } from './product-code';

/** What the lookup answered for a code. */
export type CodeAnswer =
	| {
			status: 'inStock';
			item: {
				id: string;
				title: string;
				count: number;
				free: number;
				storedAt: string | null;
				photoId: string | null;
			};
	  }
	| {
			status: 'found';
			title: string;
			source: 'dnb' | 'upcitemdb' | 'demo';
			picture: string | null;
			description: string | null;
	  }
	| { status: 'unknown' }
	| { status: 'unavailable' }
	| { status: 'off' };

/** Which message stands under the code field. */
export type CodeStrip =
	'hint' | 'bad' | 'looking' | 'found' | 'inStock' | 'unknown' | 'later' | 'byHand';

/** The message for what is typed, the connection and the answer so far. */
export function codeStrip(input: {
	text: string;
	online: boolean;
	answer: CodeAnswer | null;
}): CodeStrip {
	const reading = readProductCode(input.text);
	if (!reading.ok) return reading.reason === 'empty' ? 'hint' : 'bad';
	if (!input.online) return 'later';
	if (input.answer === null) return 'looking';
	switch (input.answer.status) {
		case 'unavailable':
			return 'later';
		case 'off':
			return 'byHand';
		default:
			return input.answer.status;
	}
}

/** The typed title, else the checked code, else nothing. */
export function titleToSave(input: { typedTitle: string; text: string }): string {
	const typed = input.typedTitle.trim();
	if (typed !== '') return typed;
	const reading = readProductCode(input.text);
	return reading.ok ? reading.code : '';
}

/** A field nobody touched holds what the answer found, or nothing. */
export function titleAfterAnswer(input: {
	current: string;
	touched: boolean;
	answer: CodeAnswer | null;
}): string {
	if (input.touched) return input.current;
	return input.answer?.status === 'found' ? input.answer.title : '';
}

/** The description field's text and what the last answer brought for it. */
export interface DescriptionState {
	text: string;
	suggestion: string | null;
}

/** An empty field with nothing suggested. */
export const NO_DESCRIPTION: DescriptionState = { text: '', suggestion: null };

/** The field follows a new suggestion unless the member wrote their own words. */
export function descriptionAfterAnswer(
	state: DescriptionState,
	answer: CodeAnswer | null
): DescriptionState {
	const suggestion = answer?.status === 'found' ? answer.description : null;
	if (suggestion === state.suggestion) return state;
	const untouched = state.text.trim() === '' || state.text === state.suggestion;
	return { text: untouched ? (suggestion ?? '') : state.text, suggestion };
}

/** The one button under the description field. */
export function descriptionButton(state: DescriptionState): 'clear' | 'restore' | 'none' {
	if (state.text.trim() !== '') return 'clear';
	return state.suggestion === null ? 'none' : 'restore';
}

/** The picture slot: the member's own picture, and the lookup's suggestion. */
export interface PictureState {
	own: boolean;
	suggestion: string | null;
	dropped: boolean;
}

/** An empty slot. */
export const NO_PICTURE: PictureState = { own: false, suggestion: null, dropped: false };

/** A new suggestion replaces the old one and is shown again. */
export function pictureAfterAnswer(state: PictureState, answer: CodeAnswer | null): PictureState {
	const suggestion = answer?.status === 'found' ? answer.picture : null;
	if (suggestion === state.suggestion) return state;
	return { own: state.own, suggestion, dropped: false };
}

/** Which picture the slot shows. */
export function shownPicture(state: PictureState): 'own' | 'suggestion' | 'none' {
	if (state.own) return 'own';
	return state.suggestion !== null && !state.dropped ? 'suggestion' : 'none';
}

/** A tap removes the own picture, else drops or restores the suggestion. */
export function tapSlot(state: PictureState): PictureState {
	if (state.own) return { ...state, own: false };
	if (state.suggestion === null) return state;
	return { ...state, dropped: !state.dropped };
}
