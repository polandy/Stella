import { describe, expect, it } from 'bun:test';
import { createPendingRemovals, UNDO_WINDOW_MS, type Scheduler } from './pending-removals';

/** A scheduler whose clock only moves when the test says so. */
function fakeScheduler() {
	let now = 0;
	let nextHandle = 1;
	const timers = new Map<number, { at: number; fn: () => void }>();
	const scheduler: Scheduler = {
		setTimeout(fn, ms) {
			const handle = nextHandle++;
			timers.set(handle, { at: now + ms, fn });
			return handle;
		},
		clearTimeout(handle) {
			timers.delete(handle as number);
		}
	};
	return {
		scheduler,
		advance(ms: number) {
			now += ms;
			for (const [handle, timer] of [...timers]) {
				if (timer.at <= now) {
					timers.delete(handle);
					timer.fn();
				}
			}
		},
		get armed() {
			return timers.size;
		}
	};
}

function commitRecorder() {
	const committed: string[] = [];
	return {
		committed,
		commit: (key: string) => async () => {
			committed.push(key);
		}
	};
}

function setup(windowMs = UNDO_WINDOW_MS) {
	const clock = fakeScheduler();
	const errors: string[] = [];
	const store = createPendingRemovals({
		scheduler: clock.scheduler,
		windowMs,
		onCommitFailed: (removal, error) => errors.push(`${removal.key}: ${(error as Error).message}`)
	});
	return { clock, store, errors };
}

describe('createPendingRemovals', () => {
	it('hides the item at once but commits nothing until the window closes', async () => {
		const { clock, store } = setup();
		const { committed, commit } = commitRecorder();

		store.remove({ key: 'journal:a', label: 'Removed entry', commit: commit('journal:a') });

		expect(store.isPending('journal:a')).toBe(true);
		expect(store.snapshot().removals.map((r) => r.key)).toEqual(['journal:a']);
		expect(committed).toEqual([]);

		clock.advance(UNDO_WINDOW_MS - 1);
		expect(committed).toEqual([]);

		clock.advance(1);
		await settled();
		expect(committed).toEqual(['journal:a']);
		expect(store.isPending('journal:a')).toBe(false);
	});

	it('undo within the window cancels the commit for good', async () => {
		const { clock, store } = setup();
		const { committed, commit } = commitRecorder();
		store.remove({
			key: 'interaction:b',
			label: 'Removed interaction',
			commit: commit('interaction:b')
		});

		store.undo('interaction:b');

		expect(store.isPending('interaction:b')).toBe(false);
		expect(clock.armed).toBe(0);
		clock.advance(UNDO_WINDOW_MS * 2);
		await settled();
		expect(committed).toEqual([]);
	});

	it('flush commits everything still pending, in the order it was removed', async () => {
		const { clock, store } = setup();
		const { committed, commit } = commitRecorder();
		store.remove({ key: 'a', label: 'Removed', commit: commit('a') });
		store.remove({ key: 'b', label: 'Removed', commit: commit('b') });
		store.undo('a');
		store.remove({ key: 'c', label: 'Removed', commit: commit('c') });

		await store.flush();

		expect(committed).toEqual(['b', 'c']);
		expect(store.snapshot().removals).toEqual([]);
		expect(clock.armed).toBe(0);
	});

	it('two flushes in a row — navigation and pagehide both fire — send each removal once', async () => {
		const { store } = setup();
		const { committed, commit } = commitRecorder();
		let release: () => void = () => {};
		store.remove({
			key: 'slow',
			label: 'Removed',
			commit: () => new Promise<void>((r) => (release = r))
		});
		store.remove({ key: 'b', label: 'Removed', commit: commit('b') });

		const first = store.flush();
		const second = store.flush();
		release();
		await Promise.all([first, second]);

		expect(committed).toEqual(['b']);
	});

	it('ignores a second removal of a key that is already pending, so a double click commits once', async () => {
		const { clock, store } = setup();
		const { committed, commit } = commitRecorder();
		store.remove({ key: 'a', label: 'Removed', commit: commit('a') });
		store.remove({ key: 'a', label: 'Removed', commit: commit('a') });

		clock.advance(UNDO_WINDOW_MS);
		await settled();

		expect(committed).toEqual(['a']);
	});

	it('a commit that fails brings the item back and reports the failure instead of swallowing it', async () => {
		const { clock, store, errors } = setup();
		const seen: string[][] = [];
		store.subscribe(() => seen.push(store.snapshot().removals.map((r) => r.key)));
		store.remove({
			key: 'a',
			label: 'Removed',
			commit: async () => {
				throw new Error('offline');
			}
		});

		clock.advance(UNDO_WINDOW_MS);
		await settled();

		expect(store.isPending('a')).toBe(false);
		expect(errors).toEqual(['a: offline']);
		// the subscriber saw the item go pending and then come back
		expect(seen).toEqual([['a'], []]);
	});

	it('undo of an unknown key is a no-op rather than a crash', () => {
		const { store } = setup();
		expect(() => store.undo('nothing')).not.toThrow();
	});

	it('notices are shown for one window and then dropped', () => {
		const { clock, store } = setup();

		store.notify('Saved');
		expect(store.snapshot().notices.map((n) => n.text)).toEqual(['Saved']);

		clock.advance(UNDO_WINDOW_MS);
		expect(store.snapshot().notices).toEqual([]);
	});

	it('names the notice it shows, so a list can keep what it announces in view as long as it stands', () => {
		const { clock, store } = setup();

		const id = store.notify('Done: Give back the book', () => {});
		expect(store.snapshot().notices.map((n) => n.id)).toEqual([id]);
		expect(store.notify('Saved')).not.toBe(id);

		clock.advance(UNDO_WINDOW_MS);
		expect(store.snapshot().notices).toEqual([]);
	});

	it('a notice can carry a link to what it announces, and has none otherwise', () => {
		const { store } = setup();

		store.notify('Saved');
		store.notifyWithLink('Lena Köhler added', { label: 'Open', href: '/contacts/c-1' });

		expect(store.snapshot().notices.map((n) => [n.text, n.undoable, n.link])).toEqual([
			['Saved', false, null],
			['Lena Köhler added', false, { label: 'Open', href: '/contacts/c-1' }]
		]);
	});

	it('a linked notice can stand for a window of its own, held and released like the others', () => {
		const { clock, store } = setup();

		store.notifyWithLink('Moment saved', { label: 'Show', href: '#moment-e-1' }, 5000);
		clock.advance(4999);
		expect(store.snapshot().notices.map((n) => n.text)).toEqual(['Moment saved']);
		store.hold();
		clock.advance(UNDO_WINDOW_MS);
		store.release();
		clock.advance(4999);
		expect(store.snapshot().notices.map((n) => n.text)).toEqual(['Moment saved']);
		clock.advance(1);
		expect(store.snapshot().notices).toEqual([]);
	});
});

// Already stored, so nothing happens when the window closes and *Undo* sends the taking back.
describe('a notice that can be taken back', () => {
	it('says whether it carries Undo', () => {
		const { store } = setup();
		store.notify('Saved');
		store.notify('2 links saved', () => {});
		expect(store.snapshot().notices.map((n) => [n.text, n.undoable])).toEqual([
			['Saved', false],
			['2 links saved', true]
		]);
	});

	it('runs the taking back once and drops the notice when Undo is pressed', () => {
		const { store } = setup();
		const takenBack: string[] = [];
		store.notify('2 links saved', () => takenBack.push('batch'));
		const [notice] = store.snapshot().notices;

		store.takeBack(notice.id);
		store.takeBack(notice.id);

		expect(takenBack).toEqual(['batch']);
		expect(store.snapshot().notices).toEqual([]);
	});

	it('takes nothing back when its window closes unpressed', () => {
		const { clock, store } = setup();
		const takenBack: string[] = [];
		store.notify('2 links saved', () => takenBack.push('batch'));

		clock.advance(UNDO_WINDOW_MS);

		expect(store.snapshot().notices).toEqual([]);
		expect(takenBack).toEqual([]);
	});

	it('ignores Undo on a notice that has none', () => {
		const { store } = setup();
		store.notify('Saved');
		const [notice] = store.snapshot().notices;

		store.takeBack(notice.id);

		expect(store.snapshot().notices.map((n) => n.text)).toEqual(['Saved']);
	});
});

// Taking the step on closes the notice, so it runs once and Undo is no longer offered (docs/dev/02 §2.27.8).
describe('a notice with a step on', () => {
	it('names its step, and none without one', () => {
		const { store } = setup();
		store.notify('Saved');
		store.notify('Done: Climbing hall', () => {}, { label: 'Write a moment', run: () => {} });
		expect(store.snapshot().notices.map((n) => [n.undoable, n.action])).toEqual([
			[false, null],
			[true, 'Write a moment']
		]);
	});

	it('carries a link beside Undo, and says whether Undo can run now', () => {
		const { store } = setup();
		const link = { label: 'Show', href: '#moment-e-1' };
		let online = true;
		store.notify('Moment saved', () => {}, undefined, { link, canTakeBack: () => online });
		const notice = store.snapshot().notices[0]!;
		expect(notice).toMatchObject({ text: 'Moment saved', undoable: true, link });
		expect(notice.canTakeBack?.()).toBe(true);
		online = false;
		expect(notice.canTakeBack?.()).toBe(false);
	});

	it('tells a removal that it was undone, once and only then', () => {
		const { store } = setup();
		const undone: string[] = [];
		const removal = { label: 'Moment removed', commit: () => {} };
		store.remove({ ...removal, key: 'journal:1', onUndone: () => undone.push('1') });
		store.remove({ ...removal, key: 'journal:2', onUndone: () => undone.push('2') });
		store.undo('journal:1');
		store.undo('journal:1');
		void store.flush();
		expect(undone).toEqual(['1']);
	});

	it('runs the step once and drops the notice, without taking anything back', () => {
		const { store } = setup();
		const ran: string[] = [];
		store.notify('Done: Climbing hall', () => ran.push('undo'), {
			label: 'Write a moment',
			run: () => ran.push('moment')
		});
		const [notice] = store.snapshot().notices;

		store.act(notice.id);
		store.act(notice.id);
		store.takeBack(notice.id);

		expect(ran).toEqual(['moment']);
		expect(store.snapshot().notices).toEqual([]);
	});

	it('runs no step once Undo was pressed', () => {
		const { store } = setup();
		const ran: string[] = [];
		store.notify('Done: Climbing hall', () => ran.push('undo'), {
			label: 'Write a moment',
			run: () => ran.push('moment')
		});
		const [notice] = store.snapshot().notices;

		store.takeBack(notice.id);
		store.act(notice.id);

		expect(ran).toEqual(['undo']);
	});

	it('ignores the step on a notice that offers none', () => {
		const { store } = setup();
		store.notify('Saved');
		const [notice] = store.snapshot().notices;

		store.act(notice.id);

		expect(store.snapshot().notices.map((n) => n.text)).toEqual(['Saved']);
	});
});

// Hovered or focused, the window stands still and restarts in full once let go (WCAG 2.2.1).
describe('holding the window open', () => {
	it('commits nothing while held, however long it is held', async () => {
		const { clock, store } = setup();
		const { committed, commit } = commitRecorder();
		store.remove({ key: 'note:a', label: 'Note removed', commit: commit('note:a') });

		clock.advance(UNDO_WINDOW_MS - 1);
		store.hold();
		clock.advance(UNDO_WINDOW_MS * 10);
		await settled();

		expect(committed).toEqual([]);
		expect(store.isPending('note:a')).toBe(true);
	});

	it('gives a full window again once let go, then commits', async () => {
		const { clock, store } = setup();
		const { committed, commit } = commitRecorder();
		store.remove({ key: 'note:a', label: 'Note removed', commit: commit('note:a') });
		clock.advance(UNDO_WINDOW_MS - 1);
		store.hold();

		store.release();
		clock.advance(UNDO_WINDOW_MS - 1);
		await settled();
		expect(committed).toEqual([]);

		clock.advance(1);
		await settled();
		expect(committed).toEqual(['note:a']);
	});

	it('does not start the window of a removal made while held until it is let go', async () => {
		const { clock, store } = setup();
		const { committed, commit } = commitRecorder();
		store.hold();
		store.remove({ key: 'note:b', label: 'Note removed', commit: commit('note:b') });

		clock.advance(UNDO_WINDOW_MS * 2);
		await settled();
		expect(committed).toEqual([]);

		store.release();
		clock.advance(UNDO_WINDOW_MS);
		await settled();
		expect(committed).toEqual(['note:b']);
	});

	it('keeps a notice up while held', () => {
		const { clock, store } = setup();
		store.notify('Saved');
		store.hold();

		clock.advance(UNDO_WINDOW_MS * 2);
		expect(store.snapshot().notices.map((n) => n.text)).toEqual(['Saved']);

		store.release();
		clock.advance(UNDO_WINDOW_MS);
		expect(store.snapshot().notices).toEqual([]);
	});

	it('still lets undo and leaving the page through while held', async () => {
		const { clock, store } = setup();
		const { committed, commit } = commitRecorder();
		store.remove({ key: 'note:a', label: 'Note removed', commit: commit('note:a') });
		store.remove({ key: 'note:b', label: 'Note removed', commit: commit('note:b') });
		store.hold();

		store.undo('note:a');
		await store.flush();

		expect(committed).toEqual(['note:b']);
		// Nothing is left armed behind the flush to fire later.
		store.release();
		clock.advance(UNDO_WINDOW_MS);
		await settled();
		expect(committed).toEqual(['note:b']);
	});

	it('treats a second hold or a stray release as a no-op', async () => {
		const { clock, store } = setup();
		const { committed, commit } = commitRecorder();
		store.remove({ key: 'note:a', label: 'Note removed', commit: commit('note:a') });

		store.release();
		store.hold();
		store.hold();
		store.release();
		expect(clock.armed).toBe(1);

		clock.advance(UNDO_WINDOW_MS);
		await settled();
		expect(committed).toEqual(['note:a']);
	});
});

/** Lets the promise chains started by a fired timer run to completion. */
async function settled() {
	for (let i = 0; i < 4; i++) await Promise.resolve();
}

// Taking the offer runs once and leaves Undo alone; the window is untouched, so the save is still sent (docs/dev/02 §2.2.4.5).
describe('an offer beside Undo', () => {
	it('runs once, leaves the toast, and keeps the window running', () => {
		const timer = fakeScheduler();
		const rec = commitRecorder();
		const store = createPendingRemovals({ scheduler: timer.scheduler, onCommitFailed: () => {} });
		let accepted = 0;
		store.remove({
			key: 'names:1',
			label: 'Saved',
			commit: rec.commit('names:1'),
			offer: { label: 'Yes', accept: () => accepted++ }
		});

		store.accept('names:1');
		store.accept('names:1');

		expect(accepted).toBe(1);
		expect(store.snapshot().removals[0]?.offer).toBeUndefined();
		expect(store.isPending('names:1')).toBe(true);
		timer.advance(UNDO_WINDOW_MS);
		expect(rec.committed).toEqual(['names:1']);
	});
});
