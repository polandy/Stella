import { describe, expect, it } from 'bun:test';
import { addedNotice, savedNotice, setIdOf, tookMomentBack, tookRecordBack } from './saved-notice';

// The toast after a moment's save, edit or keeping (docs/dev/02 §2.23).

const SET = 'set-1';

describe('savedNotice', () => {
	it('a saved moment online offers Undo through its set and Show', () => {
		expect(savedNotice({ what: 'saved', online: true, setId: SET })).toEqual({
			text: 'home.momentSaved',
			undo: 'set',
			show: true
		});
	});

	it('an edited moment offers Undo and no Show', () => {
		expect(savedNotice({ what: 'edited', online: true, setId: SET })).toEqual({
			text: 'home.momentChanged',
			undo: 'set',
			show: false
		});
	});

	it.each([true, false])(
		'a moment kept offline offers Undo through the outbox, reachable %p',
		(online) => {
			expect(savedNotice({ what: 'keptOffline', online, setId: null })).toEqual({
				text: 'home.momentKept',
				undo: 'outbox',
				show: false
			});
		}
	);

	it.each(['saved', 'edited'] as const)('a sent moment offline shows Undo disabled: %s', (what) => {
		expect(savedNotice({ what, online: false, setId: SET }).undo).toBe('disabled');
	});

	it.each([true, false])('without a set id there is no Undo, reachable %p', (online) => {
		expect(savedNotice({ what: 'saved', online, setId: null })).toEqual({
			text: 'home.momentSaved',
			undo: 'none',
			show: true
		});
		expect(savedNotice({ what: 'edited', online, setId: null }).undo).toBe('none');
	});
});

describe('tookMomentBack', () => {
	it('says so only when the moment itself went back', () => {
		expect(tookMomentBack({ status: 'undone', kept: [] })).toBe(true);
		expect(tookMomentBack({ status: 'undone', kept: [{ type: 'contact.add' }] })).toBe(true);
		expect(tookMomentBack({ status: 'undone', kept: [{ type: 'moment.capture' }] })).toBe(false);
		expect(tookMomentBack({ status: 'undone', kept: [{ type: 'journal.edit' }] })).toBe(false);
		expect(tookMomentBack({ status: 'refused' })).toBe(false);
		expect(tookMomentBack({ status: 'failed' })).toBe(false);
	});
});

describe('addedNotice', () => {
	it('a saved idea offers Undo through its set', () => {
		expect(addedNotice({ kind: 'idea', online: true, setId: SET })).toEqual({
			text: 'undo.saved.idea',
			undo: 'set'
		});
	});

	it('a saved to-do offers Undo', () => {
		expect(addedNotice({ kind: 'todo', online: true, setId: SET })).toEqual({
			text: 'undo.saved.todo',
			undo: 'set'
		});
	});

	it('a saved outing offers Undo', () => {
		expect(addedNotice({ kind: 'outing', online: true, setId: SET })).toEqual({
			text: 'undo.saved.outing',
			undo: 'set'
		});
	});

	it('offline shows Undo disabled', () => {
		expect(addedNotice({ kind: 'idea', online: false, setId: SET }).undo).toBe('disabled');
	});

	it.each([true, false])('without a set id there is no Undo, reachable %p', (online) => {
		expect(addedNotice({ kind: 'todo', online, setId: null }).undo).toBe('none');
	});
});

describe('setIdOf', () => {
	it('reads the set id of an answer, and nothing else', () => {
		expect(setIdOf({ giftId: 'g', changeSetId: SET })).toBe(SET);
		expect(setIdOf({ giftId: 'g' })).toBeNull();
		expect(setIdOf({ changeSetId: 7 })).toBeNull();
		expect(setIdOf(null)).toBeNull();
		expect(setIdOf(undefined)).toBeNull();
	});
});

describe('tookRecordBack', () => {
	it('says so only when nothing was left alone', () => {
		expect(tookRecordBack({ status: 'undone', kept: [] })).toBe(true);
		expect(tookRecordBack({ status: 'undone', kept: [{ type: 'gift.add' }] })).toBe(false);
		expect(tookRecordBack({ status: 'refused' })).toBe(false);
		expect(tookRecordBack({ status: 'failed' })).toBe(false);
	});
});
