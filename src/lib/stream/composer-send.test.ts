import { describe, expect, it } from 'bun:test';
import type { JsonCommand, MomentCapturePayload } from '#lib/commands/commands.js';
import type { LibraryPhoto } from '#lib/immich/library.js';
import type { KeptPhoto } from '#lib/pwa/outbox.js';
import {
	composerAfter,
	composerAtOpen,
	type ComposerCommand,
	type ComposerEvent,
	type ComposerState
} from './composer-state';
import { reviewOf } from '#lib/assistant/review.js';
import { linkHintHref } from './link-hint';
import type { SaveExtras, SetAnswer, SetLine, UndoAnswer } from './composer-send';

// Online it waits for Stella, out of reach it is kept, a refusal keeps the draft, a save starts afresh.

const anna = {
	id: 'anna',
	displayName: 'Anna',
	firstName: 'Anna',
	lastName: 'Muster',
	visibility: 'shared' as const,
	avatarPhotoId: null
};

const opened = (anchorId: string | null = null) =>
	composerAtOpen({
		candidates: [anna],
		kept: null,
		held: { body: '@{contact:anna} came for tea ', visibility: 'shared', newPeople: [] },
		draft: null,
		anchorId,
		commandId: 'cmd-1'
	});

function run(state: ComposerState, ...events: ComposerEvent[]) {
	const commands: ComposerCommand[] = [];
	for (const event of events) {
		const next = composerAfter(state, event);
		state = next.state;
		commands.push(...next.commands);
	}
	return { state, commands };
}

const photo = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
const processed: KeptPhoto = {
	id: 'p1',
	image: photo,
	thumb: photo,
	width: 1,
	height: 1,
	takenAt: null
};
const payload: MomentCapturePayload = {
	body: '@{contact:anna} came for tea',
	entryDate: '2026-10-05',
	visibility: 'shared',
	newPeople: []
};
const submitted: ComposerEvent = { type: 'submitted', entryDate: '2026-10-05', editing: null };
const prepared = (reachable: boolean): ComposerEvent => ({
	type: 'photosPrepared',
	photos: [processed],
	reachable
});
const applied = (inPlace: boolean): ComposerEvent => ({
	type: 'answered',
	delivery: { status: 'applied', result: { entryId: 'e-1', linkSuggestion: ['anna', 'bob'] } },
	inPlace,
	nextCommandId: 'cmd-2'
});
const settled: ComposerEvent = { type: 'settled', failed: false };
const withPhoto = () => run(opened(), { type: 'photosPicked', files: [photo] }).state;

describe('submitting', () => {
	it('processes the picked photos first, the stored text as it was when Save was pressed', () => {
		const { state, commands } = run(withPhoto(), submitted);
		expect(state.sending).toEqual(payload);
		expect(commands).toEqual([{ kind: 'preparePhotos', files: [photo] }]);
	});

	it('names the person page the moment belongs to', () => {
		const { state } = run(opened('bob'), submitted);
		expect(state.sending).toEqual({ ...payload, anchorId: 'bob' });
	});

	it('keeps a person picked twice at one place as one token, for Stella and the device', () => {
		const once = opened();
		const { state } = run({ ...once, picks: [...once.picks, ...once.picks] }, submitted);
		expect(state.sending).toEqual(payload);
	});

	it('clears the last error', () => {
		const failed = run(opened(), submitted, { type: 'settled', failed: true }).state;
		expect(failed.error).toEqual({ kind: 'saveFailed' });
		expect(run(failed, submitted).state.error).toBeNull();
	});
});

describe('online', () => {
	it('sends the moment under its name, with its photos', () => {
		const { commands } = run(withPhoto(), submitted, prepared(true));
		expect(commands.at(-1)).toEqual({ kind: 'submit', id: 'cmd-1', payload, photos: [processed] });
	});

	it('goes back to the stream offering to link the first two, and starts afresh', () => {
		const { state, commands } = run(withPhoto(), submitted, prepared(true), applied(false));
		expect(commands.at(-1)).toEqual({
			kind: 'backToStream',
			href: linkHintHref(['anna', 'bob']),
			entryId: 'e-1'
		});
		expect(state).toMatchObject({ body: '', picks: [], photos: [], commandId: 'cmd-2', fresh: 1 });
		// Still saving until the stream is there.
		expect(state.sending).not.toBeNull();
		expect(run(state, settled).state.sending).toBeNull();
	});

	it('stays on a person’s page, telling the page', () => {
		const { commands } = run(opened(), submitted, prepared(true), applied(true));
		expect(commands.at(-1)).toEqual({ kind: 'onSaved' });
	});

	it('tells the page when the answer was lost and the moment kept', () => {
		const { state, commands } = run(opened(), submitted, prepared(true), {
			type: 'answered',
			delivery: { status: 'kept' },
			inPlace: false,
			nextCommandId: 'cmd-2'
		});
		expect(commands.at(-1)).toEqual({ kind: 'onKept' });
		expect(state.body).toBe('');
	});

	it('keeps the draft on a refusal, to be saved as a new moment', () => {
		const before = withPhoto();
		const { state, commands } = run(
			before,
			submitted,
			prepared(true),
			{
				type: 'answered',
				delivery: { status: 'refused', reason: 'Too long' },
				inPlace: false,
				nextCommandId: 'cmd-2'
			},
			settled
		);
		expect(commands.at(-1)?.kind).toBe('submit');
		expect(state).toMatchObject({ body: before.body, picks: before.picks, photos: [photo] });
		expect(state.error).toEqual({ kind: 'refused', reason: 'Too long' });
		expect(state.commandId).toBe('cmd-2');
		expect(state.sending).toBeNull();
	});

	it('keeps the draft when photo processing or the round trip throws', () => {
		const before = withPhoto();
		const { state } = run(before, submitted, { type: 'settled', failed: true });
		expect(state).toMatchObject({ body: before.body, photos: [photo], commandId: 'cmd-1' });
		expect(state.error).toEqual({ kind: 'saveFailed' });
		expect(state.sending).toBeNull();
	});
});

describe('out of reach', () => {
	it('keeps the moment and its photos in the outbox', () => {
		const { commands } = run(withPhoto(), submitted, prepared(false));
		expect(commands.at(-1)).toEqual({ kind: 'keep', id: 'cmd-1', payload, photos: [processed] });
	});

	it('starts afresh once kept, and tells the page', () => {
		const { state, commands } = run(withPhoto(), submitted, prepared(false), {
			type: 'keptOnDevice',
			nextCommandId: 'cmd-2'
		});
		expect(commands.at(-1)).toEqual({ kind: 'onKept' });
		expect(state).toMatchObject({ body: '', photos: [], commandId: 'cmd-2', fresh: 1 });
	});

	it('keeps the text in the field when the device refuses to keep it', () => {
		const before = opened();
		const { state } = run(before, submitted, prepared(false), { type: 'keepFailed' }, settled);
		expect(state.body).toBe(before.body);
		expect(state.error).toEqual({ kind: 'couldNotKeep' });
	});
});

describe('editing a kept moment', () => {
	const editing: ComposerEvent = { type: 'submitted', entryDate: '2026-10-05', editing: 'kept-1' };

	it('saves into the kept moment it came from, photos untouched', () => {
		const { commands } = run(opened(), editing);
		expect(commands).toEqual([{ kind: 'revise', id: 'kept-1', payload }]);
	});

	it('closes once saved', () => {
		const { state, commands } = run(opened(), editing, {
			type: 'revised',
			saved: true,
			nextCommandId: 'cmd-2'
		});
		expect(commands.at(-1)).toEqual({ kind: 'onEditDone' });
		expect(state.body).toBe('');
	});

	it('says so when the moment is already on its way', () => {
		const before = opened();
		const { state } = run(before, editing, {
			type: 'revised',
			saved: false,
			nextCommandId: 'cmd-2'
		});
		expect(state.error).toEqual({ kind: 'alreadySending' });
		expect(state.body).toBe(before.body);
	});
});

describe('reset after saving', () => {
	it('keeps the share switch, forgets the people created for the saved moment', () => {
		const typed = run(opened(), { type: 'visibilitySet', visibility: 'private' }).state;
		const created = {
			...typed,
			newPeople: [{ key: 'k', firstName: 'Lena', lastName: 'Berg', description: null }]
		};
		const { state } = run(created, submitted, prepared(true), applied(false));
		expect(state.visibility).toBe('private');
		expect(state.newPeople).toEqual([]);
	});
});

describe('saving what Sort it out proposed (§2.28.1)', () => {
	const note: JsonCommand = {
		id: 'g-1',
		issuedAt: 1,
		type: 'note.add',
		payload: { contactId: 'anna', body: 'Zieht nach Bern', visibility: 'shared', isPinned: false }
	};
	const lines: SetLine[] = [
		{ action: 'note.add', changes: false, name: 'Anna', value: 'Zieht nach Bern' },
		{ action: 'moment', changes: false, name: null, value: null }
	];
	const review = reviewOf(
		{ intent: 'moment', people: [], proposals: [], notYet: [], unread: 0, names: {}, context: {} },
		'tea'
	);
	const extras = (over: Partial<SaveExtras> = {}, id = 'set-1'): ComposerEvent => ({
		type: 'submitted',
		entryDate: '2026-10-05',
		editing: null,
		extras: {
			anchorId: 'tom',
			subjectIds: ['lea'],
			moment: true,
			set: { id, items: [{ command: note, expect: null }], keys: ['0'], lines, review },
			...over
		}
	});
	const answer = (said: SetAnswer): ComposerEvent => ({ type: 'setAnswered', answer: said });
	const done = answer({ status: 'applied' });
	const savedMoment: ComposerEvent = {
		type: 'answered',
		delivery: {
			status: 'applied',
			result: {
				entryId: 'e-1',
				anchorContactId: 'tom',
				linkSuggestion: null,
				writtenDigest: 'd1'
			}
		},
		inPlace: false,
		nextCommandId: 'cmd-2'
	};
	const undoAsked: ComposerEvent = { type: 'undoAsked' };
	const undoDone: ComposerEvent = {
		type: 'undoAnswered',
		answer: { status: 'undone', kept: [] }
	};
	const removed = (outcome: 'removed' | 'changed' | 'failed' = 'removed'): ComposerEvent => ({
		type: 'momentRemoved',
		outcome
	});
	const wrote = {
		digest: 'd1',
		photos: [{ sizeBytes: photo.size, width: 1, height: 1 }],
		immichTokens: []
	};
	const refusedMoment: ComposerEvent = {
		type: 'answered',
		delivery: { status: 'refused', reason: 'Too long' },
		inPlace: false,
		nextCommandId: 'cmd-2'
	};
	const kinds = (commands: ComposerCommand[]) => commands.map((c) => c.kind);
	const saved = () => run(opened(), extras(), done, prepared(true), savedMoment, settled);

	describe('with a new person', () => {
		const key = 'new:yara stein';
		const adding: SaveExtras = {
			anchorId: key,
			subjectIds: ['lea', key],
			moment: true,
			set: {
				id: 'set-1',
				items: [{ command: note, expect: null, as: key }],
				keys: [key],
				lines: [{ action: 'contact.add', changes: false, name: 'Yara Stein', value: null }],
				review
			}
		};
		const save = extras(adding);
		const added = answer({ status: 'applied', added: { [key]: 'yara' } });
		const saved = () => run(opened(), save, added, prepared(true), savedMoment, settled);

		it('files the moment on the id the person got', () => {
			const { state } = run(opened(), save, added);
			expect(state.sending).toMatchObject({ anchorId: 'yara', subjectIds: ['lea', 'yara'] });
			expect(state.people).toMatchObject({ anchorId: 'yara', subjectIds: ['lea', 'yara'] });
			// An undo may take the person away again, so the restored text names them no longer.
			expect(state.result?.people).toEqual({ anchorId: null, subjectIds: ['lea'] });
		});

		it('keeps no made-up id when the set is not applied', () => {
			const { state } = run(opened(), save, answer({ status: 'failed', reason: null }));
			expect(state.people).toMatchObject({ anchorId: null, subjectIds: ['lea'] });
		});

		it('gives the text back and drops the moment’s line when the set then stays', () => {
			const lines = [
				...adding.set.lines,
				{ action: 'moment' as const, changes: false, name: null, value: null }
			];
			const listed = extras({ ...adding, set: { ...adding.set, lines } });
			const { state } = run(
				run(opened(), listed, added, prepared(true), savedMoment, settled).state,
				undoAsked,
				removed(),
				{ type: 'undoAnswered', answer: { status: 'refused', reason: 'Not now' } }
			);
			expect(state.result).toMatchObject({ status: 'saved', error: 'Not now', moment: null });
			expect(state.result?.lines.map((line) => line.action)).toEqual(['contact.add']);
			expect(state.body).toBe(opened().body);
		});

		it('takes the moment away before the set, so the person is free to go', () => {
			const asked = run(saved().state, undoAsked);
			expect(kinds(asked.commands)).toEqual(['removeMoment']);
			const gone = run(asked.state, removed());
			expect(gone.commands).toEqual([{ kind: 'undoSet', id: 'set-1' }]);
			const done = run(gone.state, undoDone);
			expect(done.state.result).toMatchObject({ status: 'undone', momentLeft: null });
			expect(kinds(done.commands)).toEqual(['onSetSaved']);
			expect(done.state.body).not.toBe('');
		});

		it('says the moment stayed when it was changed meanwhile', () => {
			const { state } = run(saved().state, undoAsked, removed('changed'), undoDone);
			expect(state.result).toMatchObject({
				status: 'undone',
				momentLeft: { why: 'changed', contactId: 'tom' }
			});
		});
	});

	it('sends the set before the moment', () => {
		const first = run(opened(), extras());
		expect(first.commands).toEqual([
			{ kind: 'applySet', id: 'set-1', items: [{ command: note, expect: null }] }
		]);
		expect(kinds(run(first.state, done).commands)).toEqual(['setApplied', 'preparePhotos']);
		expect(kinds(run(opened(), extras(), done, prepared(true)).commands).slice(-1)).toEqual([
			'submit'
		]);
	});

	it('saves the moment about the people it recognised', () => {
		const { state } = run(opened(), extras());
		expect(state.sending).toEqual({ ...payload, anchorId: 'tom', subjectIds: ['lea'] });
	});

	it('sends one id for a double press', () => {
		const { commands } = run(opened(), extras(), extras({}, 'set-2'));
		expect(commands.filter((c) => c.kind === 'applySet')).toHaveLength(1);
		expect(commands[0]).toMatchObject({ id: 'set-1' });
	});

	it('sends the same rows again under the same id after a lost answer', () => {
		const lost = run(opened(), extras(), answer({ status: 'failed', reason: null }), settled);
		expect(lost.state.error).toEqual({ kind: 'saveFailed' });
		expect(lost.state.body).not.toBe('');
		expect(run(lost.state, extras({}, 'set-2')).commands[0]).toMatchObject({ id: 'set-1' });
		const other: SaveExtras['set'] = {
			id: 'set-3',
			items: [{ command: note, expect: 'Zieht' }],
			keys: ['0'],
			lines,
			review
		};
		expect(run(lost.state, extras({ set: other })).commands[0]).toMatchObject({ id: 'set-3' });
	});

	it('says why when Stella could not read the set', () => {
		const { state } = run(opened(), extras(), answer({ status: 'failed', reason: 'Unread' }));
		expect(state.error).toEqual({ kind: 'refused', reason: 'Unread' });
	});

	it('tells the rows what changed meanwhile and saves nothing', () => {
		const { state, commands } = run(
			opened(),
			extras(),
			answer({ status: 'stale', items: [{ index: 0, current: 'Zieht' }] }),
			settled
		);
		expect(commands.at(-1)).toEqual({
			kind: 'setUnwritten',
			unwritten: { stale: [{ key: '0', current: 'Zieht' }], refused: null }
		});
		expect(kinds(commands)).not.toContain('preparePhotos');
		expect(state).toMatchObject({ result: null, sending: null, fresh: 0 });
		expect(state.body).not.toBe('');
	});

	it('tells the refused row why and saves nothing', () => {
		const { state, commands } = run(
			opened(),
			extras(),
			answer({ status: 'refused', index: 0, reason: 'Too long' })
		);
		expect(commands.at(-1)).toEqual({
			kind: 'setUnwritten',
			unwritten: { stale: [], refused: { key: '0', reason: 'Too long' } }
		});
		expect(state.result).toBeNull();
	});

	it('names the saved moment on the list and clears the field', () => {
		const { state, commands } = saved();
		expect(commands.at(-1)).toEqual({ kind: 'onSetSaved', href: linkHintHref(null) });
		expect(state.body).toBe('');
		expect(state.result).toMatchObject({
			id: 'set-1',
			status: 'saved',
			moment: { state: 'saved', entryId: 'e-1', contactId: 'tom' }
		});
	});

	it('with the moment unticked, saves only the rows', () => {
		const { state, commands } = run(opened(), extras({ moment: false }), done, settled);
		expect(kinds(commands)).toEqual(['applySet', 'setApplied', 'onSetSaved']);
		expect(state).toMatchObject({ body: '', sending: null, result: { moment: null } });
	});

	it('keeps the text and offers the undo when the moment is refused', () => {
		const { state } = run(opened(), extras(), done, prepared(true), refusedMoment, settled);
		expect(state.body).not.toBe('');
		expect(state.error).toEqual({ kind: 'refused', reason: 'Too long' });
		expect(state.result).toMatchObject({ status: 'saved', moment: { state: 'pending' } });
		const undo = run(state, { type: 'undoAsked' });
		expect(undo.commands).toEqual([{ kind: 'undoSet', id: 'set-1' }]);
	});

	it('saves the owed moment again about the same people, and names it on the list', () => {
		const failed = run(opened(), extras(), done, prepared(true), refusedMoment, settled).state;
		const again = run(failed, submitted, prepared(true), savedMoment);
		expect(again.commands.find((c) => c.kind === 'submit')).toMatchObject({
			payload: { anchorId: 'tom', subjectIds: ['lea'] }
		});
		expect(again.state.result?.moment).toEqual({
			state: 'saved',
			entryId: 'e-1',
			contactId: 'tom',
			written: wrote
		});
		expect(again.state.people).toBeNull();
	});

	it('remembers a kept moment and leaves the page open', () => {
		const { state, commands } = run(opened(), extras(), done, prepared(true), {
			type: 'answered',
			delivery: { status: 'kept' },
			inPlace: false,
			nextCommandId: 'cmd-2'
		});
		expect(kinds(commands)).not.toContain('onKept');
		expect(state.result?.moment).toEqual({ state: 'kept', commandId: 'cmd-1' });
		const undone = run(
			state,
			settled,
			{ type: 'undoAsked' },
			{
				type: 'undoAnswered',
				answer: { status: 'undone', kept: [] }
			}
		);
		expect(undone.commands.at(-1)).toEqual({ kind: 'discardKept', id: 'cmd-1' });
	});

	it('takes back the set, then the moment, and only then gives the text back', () => {
		const asked = run(saved().state, undoAsked, {
			type: 'undoAnswered',
			answer: { status: 'undone', kept: [{ index: 0, title: 'Bern' }] }
		});
		expect(asked.commands).toEqual([
			{ kind: 'undoSet', id: 'set-1' },
			{ kind: 'removeMoment', entryId: 'e-1', contactId: 'tom', written: wrote }
		]);
		expect(asked.state).toMatchObject({ body: '', result: { status: 'undoing' } });
		const gone = run(asked.state, removed());
		expect(gone.commands).toEqual([{ kind: 'onSetSaved', href: null }]);
		expect(gone.state.body).toBe(opened().body);
		expect(gone.state.picks).toEqual(opened().picks);
		expect(gone.state.result).toMatchObject({
			status: 'undone',
			momentLeft: null,
			kept: [{ name: 'Anna', title: 'Bern' }]
		});
	});

	it('gives back the chips chosen on Home, and lets them be removed again', () => {
		const chosen = run(
			opened(),
			{ type: 'aboutChosen', id: 'tom' },
			{ type: 'aboutChosen', id: 'lea' },
			extras(),
			done,
			prepared(true),
			savedMoment,
			settled
		).state;
		expect(chosen).toMatchObject({ anchorId: null, subjectIds: [] });
		const back = run(chosen, undoAsked, undoDone, removed()).state;
		expect(back).toMatchObject({ anchorId: 'tom', subjectIds: ['lea'] });
		const sent = run(back, { type: 'aboutRemoved', id: 'tom' }, submitted).state.sending;
		expect(sent).toMatchObject({ anchorId: 'lea' });
		expect(sent).not.toHaveProperty('subjectIds');
	});

	it('takes no save while the moment is being removed', () => {
		const asked = run(saved().state, { type: 'typed', text: 'x', caret: 1 }, undoAsked, undoDone);
		expect(run(asked.state, submitted).commands).toEqual([]);
	});

	it('says when the entry holds more than the save wrote, and leaves it', () => {
		const { state } = run(saved().state, undoAsked, undoDone, removed('changed'));
		expect(state.result).toMatchObject({
			status: 'undone',
			momentLeft: { why: 'changed', contactId: 'tom' }
		});
		expect(state.body).toBe(opened().body);
	});

	it('keeps a moment whose save did not say what it wrote', () => {
		const silent: ComposerEvent = {
			type: 'answered',
			delivery: {
				status: 'applied',
				result: { entryId: 'e-1', anchorContactId: 'tom', linkSuggestion: null }
			},
			inPlace: false,
			nextCommandId: 'cmd-2'
		};
		const state = run(opened(), extras(), done, prepared(true), silent, settled).state;
		const undone = run(state, undoAsked, undoDone);
		expect(kinds(undone.commands)).toEqual(['undoSet', 'onSetSaved']);
		expect(undone.state.result?.momentLeft).toEqual({ why: 'changed', contactId: 'tom' });
	});

	it('names the photos of the save when it takes the moment back', () => {
		const photos: ComposerEvent = {
			type: 'photosPrepared',
			photos: [processed],
			reachable: true
		};
		const state = run(
			opened(),
			{
				type: 'immichPhotosAdded',
				photos: [
					{
						id: 'a1',
						token: 't1',
						takenAt: null,
						thumbnailUrl: '/media/immich/t1',
						previewUrl: ''
					} as LibraryPhoto
				]
			},
			extras(),
			done,
			photos,
			savedMoment,
			settled
		).state;
		expect(run(state, undoAsked, undoDone).commands.at(-1)).toMatchObject({
			written: {
				digest: 'd1',
				photos: [{ sizeBytes: photo.size, width: 1, height: 1 }],
				immichTokens: ['t1']
			}
		});
	});

	it('says when the moment could not be removed', () => {
		const { state } = run(saved().state, undoAsked, undoDone, removed('failed'));
		expect(state.result).toMatchObject({
			status: 'undone',
			momentLeft: { why: 'failed', contactId: 'tom' }
		});
	});

	it('keeps the list open while an undo runs', () => {
		const asked = run(saved().state, undoAsked, { type: 'resultDismissed' });
		expect(asked.state.result?.status).toBe('undoing');
	});

	it('keeps the suggestions on the list, to edit them again', () => {
		expect(saved().state.result?.review).toBe(review);
	});

	it.each<[string, ComposerEvent[]]>([
		[
			'a stale set',
			[extras(), answer({ status: 'stale', items: [{ index: 0, current: 'Zieht' }] }), settled]
		],
		['a refused set', [extras(), answer({ status: 'refused', index: 0, reason: 'No' }), settled]],
		[
			'an undo',
			[extras(), done, prepared(true), savedMoment, settled, undoAsked, undoDone, removed()]
		]
	])('after %s, saves a rewritten text about the people it names', (_, events) => {
		const rewritten = run(
			opened(),
			...events,
			{ type: 'typed', text: '@{contact:anna} left', caret: 0 },
			submitted,
			prepared(true)
		);
		const sent = rewritten.commands.filter((c) => c.kind === 'submit').at(-1);
		expect(sent).toMatchObject({ payload: { body: '@{contact:anna} left' } });
		expect(sent && 'payload' in sent && sent.payload).not.toHaveProperty('anchorId');
		expect(sent && 'payload' in sent && sent.payload).not.toHaveProperty('subjectIds');
	});

	it('leaves what is being written when undoing', () => {
		const { state } = run(
			saved().state,
			{ type: 'typed', text: 'New words', caret: 9 },
			undoAsked,
			undoDone,
			removed()
		);
		expect(state.body).toBe('New words');
	});

	it.each<[string, UndoAnswer, string]>([
		['says why it can no longer be undone', { status: 'refused', reason: 'Too late' }, 'Too late'],
		['offers it again after a failure', { status: 'failed' }, '']
	])('%s, and keeps the moment', (_, said, error) => {
		const { state, commands } = run(
			saved().state,
			{ type: 'undoAsked' },
			{ type: 'undoAnswered', answer: said }
		);
		expect(kinds(commands)).toEqual(['undoSet']);
		expect(state.result).toMatchObject({ status: 'saved', error });
		expect(state.body).toBe('');
	});

	it('asks once for a double press on undo', () => {
		const { commands } = run(saved().state, { type: 'undoAsked' }, { type: 'undoAsked' });
		expect(commands).toHaveLength(1);
	});

	it('closes the list with the next plain save', () => {
		const { state } = run(
			saved().state,
			{ type: 'typed', text: '@{contact:anna} again', caret: 0 },
			submitted
		);
		expect(state.result).toBeNull();
	});

	it('closes the list on request', () => {
		expect(run(saved().state, { type: 'resultDismissed' }).state.result).toBeNull();
	});
});

describe('saving a moment about several people (§2.20.3)', () => {
	it('sends the chips as its subjects, and starts the next moment without them', () => {
		const { state, commands } = run(
			opened('anna'),
			{ type: 'subjectsAdded', ids: ['sandra', 'lea'], anchorId: 'anna' },
			{ type: 'submitted', entryDate: '2026-11-08', editing: null },
			{ type: 'photosPrepared', photos: [], reachable: true }
		);
		const submit = commands.find((c) => c.kind === 'submit');
		expect(submit && 'payload' in submit ? submit.payload.subjectIds : null).toEqual([
			'sandra',
			'lea'
		]);
		const next = run(state, {
			type: 'answered',
			delivery: { status: 'kept' },
			inPlace: true,
			nextCommandId: 'cmd-2'
		}).state;
		expect(next.subjectIds).toEqual([]);
	});

	it('sends no subjects for a moment about one person', () => {
		const { commands } = run(
			opened('anna'),
			{ type: 'submitted', entryDate: '2026-11-08', editing: null },
			{ type: 'photosPrepared', photos: [], reachable: true }
		);
		const submit = commands.find((c) => c.kind === 'submit');
		expect(submit && 'payload' in submit ? submit.payload : {}).not.toHaveProperty('subjectIds');
	});
});

// The draft names the done idea and its day; the save carries the idea, a cancelled draft keeps both (docs/dev/02 §2.27.8).
describe('a moment for a done idea', () => {
	const forIdea = () =>
		composerAtOpen({
			candidates: [anna],
			kept: null,
			held: {
				body: 'Climbing hall',
				visibility: 'private',
				newPeople: [],
				planId: 'plan-1',
				entryDate: '2026-10-03'
			},
			draft: null,
			anchorId: 'anna',
			commandId: 'cmd-1'
		});

	it('starts on the day the idea was done', () => {
		expect(forIdea().startDay).toBe('2026-10-03');
		expect(opened().startDay).toBeNull();
	});

	it('names the idea in the save', () => {
		const { state } = run(forIdea(), submitted);
		expect(state.sending).toEqual({
			body: 'Climbing hall',
			entryDate: '2026-10-05',
			visibility: 'private',
			newPeople: [],
			anchorId: 'anna',
			planId: 'plan-1'
		});
	});

	it('forgets the idea once saved', () => {
		const { state } = run(forIdea(), submitted, prepared(true), applied(true));
		expect(state).toMatchObject({ planId: null, startDay: null });
	});

	it('hands the idea and its day back with a cancelled draft', () => {
		const { commands } = run(forIdea(), { type: 'cancelled', nextCommandId: 'cmd-2' });
		expect(commands).toEqual([
			{
				kind: 'onCancel',
				draft: {
					body: 'Climbing hall',
					visibility: 'private',
					newPeople: [],
					planId: 'plan-1',
					entryDate: '2026-10-03'
				}
			}
		]);
	});
});
