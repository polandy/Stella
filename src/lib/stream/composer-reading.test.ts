import { describe, expect, it } from 'bun:test';
import type { MomentCapturePayload } from '#lib/commands/commands.js';
import type { MentionCandidate } from '#lib/mentions/mentions.js';
import { handleFor } from '#lib/mentions/picker.js';
import {
	cleared,
	composerReading,
	goesTo,
	removalOf,
	setAnswerOf,
	undoAnswerOf
} from './composer-reading';
import type { SetAnswer } from './composer-send';
import { composerAtOpen } from './composer-state';
import type { ComposerState } from './composer-state';

// A moment needs words, a person (the page's or an @mention) and no open namesake; a photo alone is not one.

const anna: MentionCandidate = { id: 'anna', displayName: 'Anna Muster' };
const thomasWork: MentionCandidate = { id: 't1', displayName: 'Thomas' };
const thomasNext: MentionCandidate = { id: 't2', displayName: 'Thomas' };
const known = [anna, thomasWork, thomasNext];

type Reading = Pick<
	ComposerState,
	'body' | 'picks' | 'anchorId' | 'subjectIds' | 'sending' | 'photos' | 'immichTokens'
>;

const onItsWay: MomentCapturePayload = {
	body: 'tea',
	entryDate: '2026-10-29',
	visibility: 'shared',
	newPeople: []
};
const photo = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
const empty: Reading = {
	body: '',
	picks: [],
	anchorId: null,
	subjectIds: [],
	sending: null,
	photos: [],
	immichTokens: []
};

const read = (more: Partial<Reading>) => composerReading({ ...empty, ...more }, known, new Map());

describe('why Save is off', () => {
	it('is on with words and a person, from the page or an @mention', () => {
		for (const state of [
			{ body: 'tea', anchorId: 'anna' },
			{ body: `tea with ${handleFor(anna)}` }
		]) {
			expect(read(state)).toMatchObject({ blocked: null, canSave: true, saveHint: null });
		}
	});

	it('a text with a chosen person and no @ can be saved', () => {
		for (const state of [{ anchorId: 'anna' }, { subjectIds: ['anna'] }]) {
			expect(read({ body: 'tea', ...state })).toMatchObject({ blocked: null, canSave: true });
		}
		expect(read({ body: 'tea' })).toMatchObject({ blocked: 'noPerson' });
	});

	it('wants words first, even with a photo and the page’s person', () => {
		expect(read({ photos: [photo], anchorId: 'anna' }).blocked).toBe('noText');
		expect(read({ body: '   ', immichTokens: ['t-a'] }).blocked).toBe('noText');
	});

	it('wants a person once there are words', () => {
		expect(read({ body: 'Nice day', photos: [photo] })).toMatchObject({
			blocked: 'noPerson',
			canSave: false
		});
	});

	it('leaves an open namesake to the box asking which one, not to a missing person', () => {
		expect(read({ body: '@Thomas came' }).blocked).toBe('unclear');
	});

	it('is off while the moment is on its way', () => {
		expect(read({ body: 'tea', anchorId: 'anna', sending: onItsWay }).blocked).toBe('sending');
	});
});

describe('asking who it is about', () => {
	it('text without a person asks who it is about and can be pressed', () => {
		expect(read({ body: 'Nice day' }).asksAbout).toBe(true);
	});

	it('an empty text does not ask', () => {
		expect(read({}).asksAbout).toBe(false);
		expect(read({ photos: [photo] }).asksAbout).toBe(false);
	});

	it('a text with a person does not ask', () => {
		expect(read({ body: 'tea', anchorId: 'anna' }).asksAbout).toBe(false);
		expect(read({ body: `tea with ${handleFor(anna)}` }).asksAbout).toBe(false);
	});

	it('text without a person plus another blocking reason does not ask', () => {
		expect(read({ body: '@Thomas came' }).asksAbout).toBe(false);
		expect(read({ body: 'tea', sending: onItsWay }).asksAbout).toBe(false);
		const unfit = composerReading({ ...empty, body: 'tea' }, known, new Map(), [
			{ displayName: 'Ottokar' }
		]);
		expect(unfit.asksAbout).toBe(false);
	});
});

describe('the line beside Save', () => {
	it('stays quiet until something is typed or a photo added', () => {
		expect(read({}).saveHint).toBeNull();
		expect(read({ anchorId: 'anna' }).saveHint).toBeNull();
	});

	it('asks for the words when only photos are there', () => {
		expect(read({ photos: [photo] }).saveHint).toBe('writeWhatHappened');
	});

	it('says nothing when only the person is missing, as Save asks for them', () => {
		expect(read({ body: 'Nice day' }).saveHint).toBeNull();
		expect(read({ body: 'Nice day', immichTokens: ['t-a'] }).saveHint).toBeNull();
	});

	it('says nothing for a namesake or a moment on its way, which have their own words', () => {
		expect(read({ body: '@Thomas came' }).saveHint).toBeNull();
		expect(read({ body: 'tea', anchorId: 'anna', sending: onItsWay }).saveHint).toBeNull();
	});
});

describe('the field emptied for the next moment', () => {
	const opened = composerAtOpen({
		candidates: [],
		kept: null,
		held: null,
		draft: 'tea',
		anchorId: null,
		commandId: 'cmd-1'
	});

	it('forgets the set on its way and whom it was about, and keeps what was saved', () => {
		const result = {
			id: 'set-1',
			lines: [],
			moment: null,
			text: 'tea',
			picks: [],
			people: { anchorId: null, subjectIds: [] },
			about: { anchorId: null, subjectIds: [] },
			status: 'saved' as const,
			review: null,
			momentLeft: null,
			photos: [],
			kept: [],
			error: null
		};
		const next = cleared(
			{
				...opened,
				people: { anchorId: 'anna', subjectIds: [], body: 'tea' },
				unanswered: { id: 'set-1', signature: '[]' },
				result
			},
			'cmd-2'
		);
		expect(next).toMatchObject({ body: '', people: null, unanswered: null, applying: null });
		expect(next.result).toEqual(result);
	});
});

describe('reading a change set’s answers', () => {
	it('takes a successful answer as it is', () => {
		const data: SetAnswer = { status: 'stale', items: [{ index: 1, current: null }] };
		expect(setAnswerOf({ type: 'success', data })).toEqual(data);
	});

	it('reads the reason of a failure, and none of an error', () => {
		const failure = { type: 'failure', data: { changeSetError: 'Unread' } };
		expect(setAnswerOf(failure)).toEqual({ status: 'failed', reason: 'Unread' });
		expect(setAnswerOf({ type: 'error' })).toEqual({ status: 'failed', reason: null });
	});

	it('reads an undo, its refusal and its error', () => {
		const data = { undone: true, kept: [] };
		expect(undoAnswerOf({ type: 'success', data })).toEqual({ status: 'undone', kept: [] });
		const failure = { type: 'failure', data: { changeSetError: 'Too late' } };
		expect(undoAnswerOf(failure)).toEqual({ status: 'refused', reason: 'Too late' });
		expect(undoAnswerOf({ type: 'error' })).toEqual({ status: 'failed' });
	});
});

describe('reading the answer to an undone moment’s removal', () => {
	it.each([
		['removed', { type: 'redirect', status: 303, location: '/' }],
		['changed', { type: 'failure', status: 409, data: { kept: true } }],
		['failed', { type: 'failure', status: 404, data: {} }],
		['failed', { type: 'error', error: {} }]
	] as const)('is %s', (outcome, answer) => {
		expect(removalOf(answer)).toBe(outcome);
	});
});

describe('whose journals the line beside Save names', () => {
	const tom = { id: 'tom', displayName: 'Tom' };

	it('names the person chosen on Home first, each once', () => {
		expect(goesTo(anna, [tom, anna])).toEqual([anna, tom]);
		expect(goesTo(anna, [])).toEqual([anna]);
	});

	it('names whom the text mentions when nobody was chosen', () => {
		expect(goesTo(null, [tom, anna])).toEqual([tom, anna]);
		expect(goesTo(null, [])).toEqual([]);
	});
});
