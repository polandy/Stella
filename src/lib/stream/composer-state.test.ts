import { describe, expect, it } from 'bun:test';
import { newPersonMentionId } from '#lib/commands/commands.js';
import type { LibraryPhoto } from '#lib/immich/library.js';
import { handleFor } from '#lib/mentions/picker.js';
import { composerPeople, composerReading, draftOf, pickerRows } from './composer-reading';
import {
	composerAfter,
	composerAtOpen,
	type ComposerCandidate,
	type ComposerCommand,
	type ComposerEvent,
	type ComposerState
} from './composer-state';

const person = (id: string, displayName: string, more: Partial<ComposerCandidate> = {}) =>
	({
		id,
		displayName,
		firstName: displayName.split(' ')[0],
		lastName: displayName.split(' ')[1] ?? null,
		visibility: 'shared',
		avatarPhotoId: null,
		...more
	}) satisfies ComposerCandidate;

const anna = person('anna', 'Anna Muster');
const thomasWork = person('t1', 'Thomas', { description: 'from work' });
const thomasNext = person('t2', 'Thomas', { description: 'next door' });
const secret = person('sec', 'Sam Secret', { visibility: 'private' });
const candidates = [anna, thomasWork, thomasNext, secret];

const opened = (more: Partial<Parameters<typeof composerAtOpen>[0]> = {}) =>
	composerAtOpen({
		candidates,
		kept: null,
		held: null,
		draft: null,
		anchorId: null,
		commandId: 'cmd-1',
		...more
	});

/** Every event in turn, and every command they asked for, in order. */
function run(state: ComposerState, ...events: ComposerEvent[]) {
	const commands: ComposerCommand[] = [];
	for (const event of events) {
		const next = composerAfter(state, event);
		state = next.state;
		commands.push(...next.commands);
	}
	return { state, commands };
}

const typed = (text: string, caret = text.length): ComposerEvent => ({
	type: 'typed',
	text,
	caret
});

function reading(state: ComposerState) {
	const { known } = composerPeople(state, candidates);
	return composerReading(state, known, new Map());
}

function rows(state: ComposerState) {
	return pickerRows(state.active, composerPeople(state, candidates).known);
}

function choose(state: ComposerState, index: number, caret = state.body.length) {
	const { audience } = composerPeople(state, candidates);
	return run(state, { type: 'rowChosen', row: rows(state)[index], caret, audience });
}

describe('opening', () => {
	it('starts empty and shared, or from what was typed before', () => {
		expect(opened()).toMatchObject({ body: '', picks: [], visibility: 'shared', fresh: 0 });
		const held = {
			body: '@{contact:anna} was here',
			visibility: 'private' as const,
			newPeople: []
		};
		const state = opened({ held });
		expect(state.body).toBe(`${handleFor(anna)} was here`);
		expect(state.picks).toEqual([{ start: 0, end: handleFor(anna).length, id: 'anna' }]);
		expect(state.visibility).toBe('private');
	});

	it('keeps a kept moment’s person page, wherever it is opened again', () => {
		const kept = {
			body: 'tea',
			entryDate: '2026-10-01',
			visibility: 'shared' as const,
			newPeople: [],
			anchorId: 'anna'
		};
		expect(opened({ kept }).anchorId).toBe('anna');
		expect(opened({ kept, anchorId: 't1' }).anchorId).toBe('t1');
	});

	it('keeps a kept moment’s Immich photos, so an edit sends them still', () => {
		const kept = {
			body: 'tea',
			entryDate: '2026-10-01',
			visibility: 'shared' as const,
			newPeople: [],
			immichTokens: ['t-a']
		};
		expect(opened({ kept }).immichTokens).toEqual(['t-a']);
		expect(opened().immichTokens).toEqual([]);
	});
});

describe('typing a mention', () => {
	it('opens the list on an @ and offers the people matching it, then a new one', () => {
		const { state } = run(opened(), typed('Tea with @Ann'));
		expect(state.active).toEqual({ start: 9, query: 'Ann' });
		expect(rows(state).map((r) => (r.kind === 'person' ? r.person.id : r.name))).toEqual([
			'anna',
			'Ann'
		]);
	});

	it('writes the picked person’s handle and remembers them against it', () => {
		const { state, commands } = choose(run(opened(), typed('@Ann')).state, 0);
		const handle = handleFor(anna);
		expect(state.body).toBe(`${handle} `);
		expect(state.picks).toEqual([{ start: 0, end: handle.length, id: 'anna' }]);
		expect(state.active).toBeNull();
		expect(commands).toEqual([{ kind: 'focusText', caret: handle.length + 1 }]);
		expect(reading(state).referenced.map((p) => p.id)).toEqual(['anna']);
		expect(reading(state).canSave).toBe(true);
	});

	it('counts a person once when the list opens again on their finished handle', () => {
		const picked = choose(run(opened(), typed('@Ann')).state, 0).state;
		const end = handleFor(anna).length;
		const reopened = run(picked, { type: 'caretMoved', caret: end }).state;
		const { state } = choose(reopened, 0, end);
		expect(state.picks).toEqual([{ start: 0, end, id: 'anna' }]);
		expect(draftOf(state).body).toBe('@{contact:anna}  ');
	});

	it('takes the namesake picked last on a finished handle, beside a mention left alone', () => {
		let state = choose(run(opened(), typed('@Ann')).state, 0).state;
		const start = state.body.length;
		state = choose(run(state, typed(`${state.body}@Thomas`)).state, 0).state;
		const end = start + '@Thomas'.length;
		expect(state.picks.at(-1)).toEqual({ start, end, id: 't1' });
		state = choose(run(state, { type: 'caretMoved', caret: end }).state, 1, end).state;
		expect(state.picks).toEqual([
			{ start: 0, end: handleFor(anna).length, id: 'anna' },
			{ start, end, id: 't2' }
		]);
		expect(draftOf(state).body).toBe('@{contact:anna} @{contact:t2}  ');
	});

	it('hands a draft on with one token, even from a state that holds a pick twice', () => {
		const once = choose(run(opened(), typed('@Ann')).state, 0).state;
		const draft = draftOf({ ...once, picks: [...once.picks, ...once.picks] });
		expect(draft.body).toBe('@{contact:anna} ');
		expect(opened({ held: draft }).picks).toEqual(once.picks);
	});

	it('lets a pick go once its name is typed over', () => {
		const picked = choose(run(opened(), typed('@Ann')).state, 0).state;
		const { state } = run(picked, typed(picked.body.replace('Muster', 'M')));
		expect(state.picks).toEqual([]);
	});

	it('moves the highlight round the list, and Escape-style closing forgets it', () => {
		let { state } = run(opened(), typed('@T'));
		const count = rows(state).length;
		state = run(state, { type: 'highlightMoved', by: -1, rows: count }).state;
		expect(state.highlighted).toBe(count - 1);
		state = run(state, { type: 'highlightMoved', by: 1, rows: count }).state;
		expect(state.highlighted).toBe(0);
		expect(run(state, { type: 'pickerClosed' }).state.active).toBeNull();
	});

	it('offers only people the moment’s audience may see', () => {
		const { state } = run(opened(), typed('@Sam'));
		expect(rows(state).filter((r) => r.kind === 'person')).toEqual([]);
		const privately = run(
			state,
			{ type: 'visibilitySet', visibility: 'private' },
			typed('@Sam')
		).state;
		expect(rows(privately)[0]).toEqual({ kind: 'person', person: secret });
	});

	it('never offers the person whose page it is', () => {
		const { state } = run(opened({ anchorId: 'anna' }), typed('@Ann'));
		expect(rows(state).filter((r) => r.kind === 'person')).toEqual([]);
		expect(reading(run(state, typed('tea')).state).canSave).toBe(true);
	});
});

describe('an unclear namesake', () => {
	it('keeps saving off while a typed @Thomas could be either', () => {
		const { state } = run(opened(), typed('@Thomas came'));
		const { unclear, canSave } = reading(state);
		expect(unclear.map((u) => u.handle)).toEqual(['Thomas']);
		expect(unclear[0].people.map((p) => p.person.id)).toEqual(['t1', 't2']);
		expect(canSave).toBe(false);
	});

	it('is resolved by picking one of them from the list', () => {
		const typedThomas = run(opened(), typed('@Thomas')).state;
		const index = rows(typedThomas).findIndex((r) => r.kind === 'person' && r.person.id === 't2');
		const { state } = choose(typedThomas, index);
		expect(reading(state).unclear).toEqual([]);
		expect(reading(state).referenced.map((p) => p.id)).toEqual(['t2']);
		expect(reading(state).canSave).toBe(true);
	});
});

describe('a new person named inline', () => {
	const creatingFrom = (text: string) => {
		const state = run(opened(), typed(text)).state;
		return choose(
			state,
			rows(state).findIndex((r) => r.kind === 'create')
		);
	};

	it('opens the panel named as typed, capitalised, and focuses it', () => {
		const { state, commands } = creatingFrom('@lena');
		expect(state.creating).toMatchObject({ firstName: 'Lena', lastName: '', description: '' });
		expect(state.active).toBeNull();
		expect(commands).toEqual([{ kind: 'focusCreate' }]);
	});

	it('starts from a namesake’s first name when the name is somebody’s already', () => {
		expect(creatingFrom('@Thomas').state.creating?.firstName).toBe('Thomas');
	});

	it('refuses a first name alone', () => {
		const { state, commands } = run(creatingFrom('@Lena').state, {
			type: 'createAdded',
			key: 'k1'
		});
		expect(state.creating).not.toBeNull();
		expect(commands).toEqual([]);
	});

	it('queues them with the moment and mentions them by their placeholder', () => {
		const { state, commands } = run(
			creatingFrom('Saw @Lena').state,
			{ type: 'createEdited', field: 'lastName', value: ' Berg ' },
			{ type: 'createAdded', key: 'k1' }
		);
		expect(state.newPeople).toEqual([
			{ key: 'k1', firstName: 'Lena', lastName: 'Berg', description: null }
		]);
		expect(state.creating).toBeNull();
		expect(state.body).toBe('Saw @LenaBerg ');
		expect(state.picks).toEqual([{ start: 4, end: 13, id: newPersonMentionId('k1') }]);
		expect(commands).toEqual([{ kind: 'focusText', caret: 14 }]);
		expect(rows(run(state, typed(`${state.body}@Len`)).state)[0]).toMatchObject({
			kind: 'person',
			person: { id: newPersonMentionId('k1') }
		});
		expect(draftOf(state).body).toBe(`Saw @{contact:${newPersonMentionId('k1')}} `);
	});

	it('goes back to the text where the @ was when cancelled', () => {
		const { state, commands } = run(creatingFrom('Saw @Lena').state, { type: 'createCancelled' });
		expect(state.creating).toBeNull();
		expect(state.body).toBe('Saw @Lena');
		expect(commands).toEqual([{ kind: 'focusText', caret: 9 }]);
	});
});

describe('photos', () => {
	const photo = new File(['x'], 'a.jpg', { type: 'image/jpeg' });

	it('holds what was picked, and nothing once the pick is emptied', () => {
		const added = run(opened(), { type: 'photosPicked', files: [photo, photo] }).state;
		expect(added.photos).toHaveLength(2);
		expect(run(added, { type: 'photosPicked', files: [] }).state.photos).toEqual([]);
	});

	const fromImmich = (id: string): LibraryPhoto => ({
		id,
		takenAt: null,
		thumbnailUrl: `/media/immich/t-${id}`,
		previewUrl: `/media/immich/p-${id}`
	});

	it('adds photos from Immich to the ones before, once, and a new pick from the device keeps them', () => {
		const once = run(opened(), { type: 'immichPhotosAdded', photos: [fromImmich('a')] }).state;
		const twice = run(once, {
			type: 'immichPhotosAdded',
			photos: [fromImmich('a'), fromImmich('b')]
		}).state;
		expect(twice.immichTokens).toEqual(['t-a', 't-b']);
		const picked = run(twice, { type: 'photosPicked', files: [photo] }).state;
		expect(picked.photos).toHaveLength(1);
		expect(picked.immichTokens).toEqual(['t-a', 't-b']);
	});

	it('drops the device’s and Immich’s photos together and keeps what was typed', () => {
		let state = run(opened(), { type: 'photosPicked', files: [photo] }).state;
		state = run(state, { type: 'immichPhotosAdded', photos: [fromImmich('a')] }).state;
		state = run(state, typed('Saw Lena')).state;
		const removed = run(state, { type: 'photosRemoved' }).state;
		expect(removed.photos).toEqual([]);
		expect(removed.immichTokens).toEqual([]);
		expect(removed.body).toBe(state.body);
	});

	it('puts the focus back in the text, as the button that removed the photos goes with them', () => {
		const state = run(opened(), { type: 'photosPicked', files: [photo] }).state;
		expect(run(state, { type: 'photosRemoved' }).commands).toEqual([
			{ kind: 'focusText', caret: null }
		]);
	});

	it('prepares only the device’s photos, and sends Immich’s as references (ADR-132)', () => {
		let state = run(opened(), { type: 'photosPicked', files: [photo] }).state;
		state = run(state, { type: 'immichPhotosAdded', photos: [fromImmich('a')] }).state;
		state = run(state, typed('Saw Lena')).state;
		const step = run(state, {
			type: 'submitted',
			entryDate: '2026-10-26',
			editing: null
		});
		expect(step.commands).toContainEqual({ kind: 'preparePhotos', files: [photo] });
		expect(step.state.sending).toMatchObject({ immichTokens: ['t-a'] });
	});
});

describe('cancelling', () => {
	it('hands back what was typed and starts afresh', () => {
		const typedText = run(opened(), typed('tea'), {
			type: 'visibilitySet',
			visibility: 'private'
		}).state;
		const { state, commands } = run(typedText, { type: 'cancelled', nextCommandId: 'cmd-2' });
		expect(commands).toEqual([
			{ kind: 'onCancel', draft: { body: 'tea', visibility: 'private', newPeople: [] } }
		]);
		expect(state).toMatchObject({ body: '', picks: [], commandId: 'cmd-2', fresh: 1 });
	});
});

// Chips beside the anchor (docs/dev/02 §2.20.3), each removable, carried by the draft and the save.
describe('the moment’s further subjects', () => {
	it('starts with none: offered, never preselected', () => {
		expect(opened({ anchorId: 'anna' }).subjectIds).toEqual([]);
	});

	it('adds people once each, never the anchor, and takes one out again', () => {
		const { state } = run(
			opened({ anchorId: 'anna' }),
			{ type: 'subjectsAdded', ids: ['t1', 'anna'], anchorId: 'anna' },
			{ type: 'subjectsAdded', ids: ['t1', 't2'], anchorId: 'anna' },
			{ type: 'aboutRemoved', id: 't1' }
		);
		expect(state.subjectIds).toEqual(['t2']);
	});

	it('keeps them in the draft and starts from them again', () => {
		const { state } = run(opened({ anchorId: 'anna' }), {
			type: 'subjectsAdded',
			ids: ['t1'],
			anchorId: 'anna'
		});
		const draft = draftOf(state);
		expect(draft.subjectIds).toEqual(['t1']);
		expect(opened({ anchorId: 'anna', held: draft }).subjectIds).toEqual(['t1']);
	});

	it('leaves them out of a draft about one person', () => {
		expect(draftOf(opened({ anchorId: 'anna' }))).not.toHaveProperty('subjectIds');
	});

	it('empties them when the moment is cancelled', () => {
		const { state } = run(
			opened({ anchorId: 'anna' }),
			{ type: 'subjectsAdded', ids: ['t1'], anchorId: 'anna' },
			{ type: 'cancelled', nextCommandId: 'cmd-2' }
		);
		expect(state.subjectIds).toEqual([]);
	});
});

describe('saying who it is about without an @', () => {
	const about = (...ids: string[]) => ids.map((id) => ({ type: 'aboutChosen' as const, id }));
	const removed = (id: string): ComposerEvent => ({ type: 'aboutRemoved', id });
	const people = ({ anchorId, subjectIds }: ComposerState) => ({ anchorId, subjectIds });

	it('aboutChosen sets the anchor when there is none', () => {
		expect(people(run(opened(), ...about('anna')).state)).toEqual({
			anchorId: 'anna',
			subjectIds: []
		});
	});

	it('aboutChosen adds a second person as a subject', () => {
		expect(people(run(opened(), ...about('anna', 't1')).state)).toEqual({
			anchorId: 'anna',
			subjectIds: ['t1']
		});
	});

	it('aboutChosen twice with one id keeps one', () => {
		expect(people(run(opened(), ...about('anna', 'anna', 't1', 't1')).state)).toEqual({
			anchorId: 'anna',
			subjectIds: ['t1']
		});
	});

	it('aboutRemoved of the anchor promotes the first subject', () => {
		const { state } = run(opened(), ...about('anna', 't1', 't2'), removed('anna'));
		expect(people(state)).toEqual({ anchorId: 't1', subjectIds: ['t2'] });
	});

	it('aboutRemoved of the only person leaves nobody', () => {
		expect(people(run(opened(), ...about('anna'), removed('anna')).state)).toEqual({
			anchorId: null,
			subjectIds: []
		});
	});

	it('never removes the person whose page it is', () => {
		const { state } = run(opened({ anchorId: 'anna' }), ...about('t1'), removed('anna'));
		expect(people(state)).toEqual({ anchorId: 'anna', subjectIds: ['t1'] });
	});

	it('keeps the chosen person in the draft and starts from them again', () => {
		const draft = draftOf(run(opened(), ...about('anna')).state);
		expect(draft.anchorId).toBe('anna');
		expect(opened({ held: draft }).anchorId).toBe('anna');
	});

	it('forgets whom Home chose once cancelled, but not the page’s person', () => {
		const cancel: ComposerEvent = { type: 'cancelled', nextCommandId: 'cmd-2' };
		expect(run(opened(), ...about('anna'), cancel).state.anchorId).toBeNull();
		expect(run(opened({ anchorId: 'anna' }), cancel).state.anchorId).toBe('anna');
	});

	it('still offers a chosen person to the @ picker on Home', () => {
		const { state } = run(opened(), ...about('anna'), typed('@Ann'));
		expect(rows(state)[0]).toMatchObject({ kind: 'person', person: { id: 'anna' } });
	});

	const save = (state: ComposerState, namesNobody: boolean) =>
		run(state, {
			type: 'submitted',
			entryDate: '2026-10-26',
			editing: null,
			namesNobody
		}).state.sending;
	const lone = () =>
		run(opened(), typed('tea'), {
			type: 'subjectsAdded',
			ids: ['t1', 't2'],
			anchorId: null
		}).state;

	it('saves the first chip as the anchor when the text names nobody any more', () => {
		expect(save(lone(), true)).toMatchObject({ anchorId: 't1', subjectIds: ['t2'] });
	});

	it('leaves the anchor to the @ while the text names somebody', () => {
		expect(save(lone(), false)).not.toHaveProperty('anchorId');
		expect(save(lone(), false)).toMatchObject({ subjectIds: ['t1', 't2'] });
	});
});

describe('composerReading with a chip its audience may not name', () => {
	it('keeps Save off and names who stands in the way', () => {
		const state = opened({ anchorId: 'anna' });
		const reading = composerReading({ ...state, body: 'Tea' }, candidates, new Map(), [secret]);
		expect(reading.blocked).toBe('unfitSubject');
		expect(reading.saveHint).toBe('unfitSubject');
		expect(reading.unfitSubject).toBe('Sam Secret');
	});
});

describe('the list of what a change set saved', () => {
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

	it('opens with neither a list nor a set on its way', () => {
		expect(opened()).toMatchObject({
			result: null,
			applying: null,
			people: null,
			unanswered: null
		});
	});

	it('goes with a cancelled draft and on request', () => {
		const state = { ...opened(), result };
		expect(run(state, { type: 'cancelled', nextCommandId: 'cmd-2' }).state.result).toBeNull();
		expect(run(state, { type: 'resultDismissed' }).state.result).toBeNull();
	});

	it('stays while the next text is typed', () => {
		expect(run({ ...opened(), result }, typed('More')).state.result).toEqual(result);
	});
});
