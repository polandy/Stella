import { describe, expect, it } from 'bun:test';
import { composerAtOpen, type ComposerState } from './composer-state';
import { LeftComposers, leftComposer } from './left-composer';

const state = (more: Partial<ComposerState> = {}): ComposerState => ({
	...composerAtOpen({
		candidates: [],
		kept: null,
		held: null,
		draft: null,
		anchorId: null,
		commandId: 'cmd-1'
	}),
	...more
});
const beside = { day: null, review: null, onSuggestions: false };

describe('leftComposer', () => {
	it('keeps what is typed, with the day chosen, and drops what belongs to the moment of leaving', () => {
		const typed = state({
			body: 'Lea heisst jetzt Meier',
			subjectIds: ['ben'],
			fresh: 2,
			active: { start: 0, query: 'Le' },
			error: { kind: 'saveFailed' }
		});
		const left = leftComposer(typed, { ...beside, day: '2026-12-20' });
		expect(left?.state).toEqual({
			...typed,
			startDay: '2026-12-20',
			fresh: 0,
			active: null,
			error: null
		});
	});

	it('drops the list of an undo still under way, which would never finish on the way back', () => {
		const result = { status: 'undoing' } as ComposerState['result'];
		expect(leftComposer(state({ body: 'x', result }), beside)?.state.result).toBeNull();
	});

	it('keeps photos without a word', () => {
		const photos = [new File(['x'], 'a.jpg')];
		expect(leftComposer(state({ photos }), beside)?.state.photos).toEqual(photos);
		expect(leftComposer(state({ immichTokens: ['t'] }), beside)?.state.immichTokens).toEqual(['t']);
	});

	it('keeps nothing of an empty field, or of a moment on its way to Stella', () => {
		expect(leftComposer(state(), beside)).toBeNull();
		expect(leftComposer(state({ body: ' \n' }), beside)).toBeNull();
		const sending = { body: 'x', visibility: 'shared', newPeople: [], entryDate: '2026-12-21' };
		expect(
			leftComposer(state({ body: 'x', sending: sending as ComposerState['sending'] }), beside)
		).toBeNull();
	});
});

describe('LeftComposers', () => {
	const left = leftComposer(state({ body: 'hallo' }), beside);

	it('hands a composer back once, to the member who left it', () => {
		const held = new LeftComposers();
		const key = held.leave('me', left);
		expect(held.take('me', key)).toBe(left);
		expect(held.take('me', key)).toBeNull();
	});

	it('hands nothing to another member, for another visit, or for an empty composer', () => {
		const held = new LeftComposers();
		const key = held.leave('me', left);
		expect(held.take('me', 'another')).toBeNull();
		expect(held.take('me', null)).toBeNull();
		expect(held.take('you', key)).toBeNull();
		expect(held.take('me', key)).toBeNull();
		expect(held.leave('me', null)).toBeNull();
	});

	it('still holds the last one when an empty composer is left after it', () => {
		const held = new LeftComposers();
		const key = held.leave('me', left);
		held.leave('me', null);
		expect(held.take('me', key)).toBe(left);
	});
});
