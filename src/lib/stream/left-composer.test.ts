import { describe, expect, it } from 'bun:test';
import {
	composerAfter,
	composerAtOpen,
	type ComposerEvent,
	type ComposerState
} from './composer-state';
import type { SetResult } from './composer-send';
import {
	HandOver,
	LeftComposers,
	holdsDraft,
	leftComposer,
	startingFrom,
	undoneDraft,
	withStartedSince
} from './left-composer';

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
const beside = { day: null, review: null, onSuggestions: false, undo: null };
const listed = (status: SetResult['status']): SetResult => ({
	id: 'set-1',
	status,
	lines: [],
	moment: null,
	text: 'Lea',
	picks: [],
	people: { anchorId: null, subjectIds: [] },
	about: { anchorId: null, subjectIds: [] },
	photos: [],
	kept: [],
	momentLeft: null,
	review: null,
	error: null
});

describe('startingFrom', () => {
	it('is the draft alone: no suggestions, no undo to take over', () => {
		const draft = state({ body: 'x' });
		expect(startingFrom(draft)).toEqual({
			state: draft,
			review: null,
			onSuggestions: false,
			undo: null
		});
	});
});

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
		const left = leftComposer(state({ body: 'x', result: listed('undoing') }), beside);
		expect(left?.state.result).toBeNull();
		expect(left?.undo).toBeNull();
	});

	it('keeps the list of an undo whose answer the next composer can be handed', () => {
		const result = listed('undoing');
		const undo = new HandOver(() => state());
		const left = leftComposer(state({ result }), { ...beside, undo });
		expect(left?.state.result).toBe(result);
		expect(left?.undo).toBe(undo);
	});

	it('hands nothing over once no undo is running', () => {
		const undo = new HandOver(() => state());
		const left = leftComposer(state({ result: listed('saved') }), { ...beside, undo });
		expect(left?.undo).toBeNull();
	});

	it('keeps the choices made before anything is written', () => {
		const chosen = state({ visibility: 'private' });
		const left = leftComposer(chosen, { ...beside, day: '2026-12-20' });
		expect(left?.state).toEqual({ ...chosen, startDay: '2026-12-20' });
	});

	it('keeps nothing of a moment on its way to Stella', () => {
		const sending = { body: 'x', visibility: 'shared', newPeople: [], entryDate: '2026-12-21' };
		expect(
			leftComposer(state({ body: 'x', sending: sending as ComposerState['sending'] }), beside)
		).toBeNull();
	});
});

describe('a save taken back', () => {
	const sending = {
		body: 'x',
		visibility: 'shared' as const,
		newPeople: [],
		entryDate: '2026-12-21'
	};

	it('is the composer as it was saved: a draft again on its day, under a new name', () => {
		const photos = [new File(['x'], 'lake.jpg')];
		const typed = state({ body: 'Swam', subjectIds: ['ben'], photos, visibility: 'private' });
		const saving = { ...typed, sending, active: { start: 0, query: 'S' } };
		expect(undoneDraft(saving, 'cmd-2')).toEqual({
			...typed,
			startDay: '2026-12-21',
			commandId: 'cmd-2'
		});
	});

	const undone = state({
		body: 'With @Lea',
		picks: [{ start: 5, end: 9, id: 'lea' }],
		commandId: 'cmd-2'
	});

	it('comes back alone when nothing was started since', () => {
		expect(withStartedSince(undone, null)).toEqual(undone);
		const result = listed('saved');
		expect(withStartedSince(undone, state({ visibility: 'private', result }))).toEqual({
			...undone,
			result
		});
	});

	it('stands above what was started since, whose picks, people and photos stay right', () => {
		const photo = new File(['x'], 'lake.jpg');
		const since = state({
			body: '@Ben too',
			picks: [{ start: 0, end: 4, id: 'ben' }],
			anchorId: 'ben',
			subjectIds: ['mia'],
			visibility: 'private',
			photos: [photo]
		});
		const both = withStartedSince({ ...undone, anchorId: 'lea' }, since);
		expect(both).toMatchObject({
			body: 'With @Lea\n\n@Ben too',
			anchorId: 'lea',
			subjectIds: ['ben', 'mia'],
			// Text typed as private is never offered as shared.
			visibility: 'private',
			photos: [photo],
			commandId: 'cmd-2'
		});
		expect(both.picks.map(({ start, end, id }) => [both.body.slice(start, end), id])).toEqual([
			['@Lea', 'lea'],
			['@Ben', 'ben']
		]);
	});

	it('adds no empty lines for a photo picked since', () => {
		const since = state({ photos: [new File(['x'], 'lake.jpg')] });
		expect(withStartedSince(undone, since).body).toBe('With @Lea');
	});
});

describe('HandOver', () => {
	/** A composer as `ComposerController` drives it, without the page. */
	interface Driven {
		state: ComposerState;
		undo: HandOver;
		dispatch(event: ComposerEvent): Promise<void>;
	}
	function composer(start: ComposerState): Driven {
		const self: Driven = {
			state: start,
			undo: new HandOver(() => self.state),
			dispatch: async (event) => {
				const forwarded = self.undo.forward(event);
				if (forwarded) return forwarded;
				self.state = composerAfter(self.state, event).state;
			}
		};
		return self;
	}
	const answered = { type: 'undoAnswered', answer: { status: 'undone', kept: [] } } as const;
	const undoing = () => state({ result: listed('undoing') });

	it('sends the answer of the undo to the composer that replaced the one asking', async () => {
		const old = composer(undoing());
		const next = composer(undoing());
		next.state = old.undo.handOver(next.state, next.dispatch);

		await old.dispatch(answered);

		expect(next.state.result?.status).toBe('undone');
		expect(next.state.body).toBe('Lea');
		expect(old.state.result?.status).toBe('undoing');
	});

	it('hands over what an undo answered before the next composer was there, keeping its day', async () => {
		const old = composer(undoing());
		const left = leftComposer(old.state, { ...beside, day: '2026-12-20', undo: old.undo })!;
		await old.dispatch(answered);

		const taken = old.undo.handOver(left.state, composer(left.state).dispatch);

		expect(taken.result?.status).toBe('undone');
		expect(taken.body).toBe('Lea');
		expect(taken.startDay).toBe('2026-12-20');
	});

	it('follows a second switch to the composer mounted last', async () => {
		const first = composer(undoing());
		const second = composer(undoing());
		second.state = first.undo.handOver(second.state, second.dispatch);
		const third = composer(second.state);
		third.state = second.undo.handOver(third.state, third.dispatch);

		await first.dispatch(answered);

		expect(third.state.result?.status).toBe('undone');
		expect(second.state.result?.status).toBe('undoing');
	});
});

describe('holdsDraft', () => {
	it('is true for words or photos, and false for blanks and choices alone', () => {
		expect(holdsDraft(state({ body: 'x' }))).toBe(true);
		expect(holdsDraft(state({ photos: [new File(['x'], 'a.jpg')] }))).toBe(true);
		expect(holdsDraft(state({ immichTokens: ['t'] }))).toBe(true);
		expect(holdsDraft(state({ body: ' \n', visibility: 'private' }))).toBe(false);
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
		expect(held.leave('me', leftComposer(state(), beside))).toBeNull();
	});

	it('still holds the last one when an empty composer is left after it', () => {
		const held = new LeftComposers();
		const key = held.leave('me', left);
		held.leave('me', null);
		expect(held.take('me', key)).toBe(left);
	});
});
