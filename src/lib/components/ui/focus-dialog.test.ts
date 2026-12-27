import { describe, expect, it } from 'bun:test';
import { focusKey, showFull, windowFit, type FocusDialogElement } from './focus-dialog';

function fakeDialog(start: 'closed' | 'inPlace' | 'full') {
	const calls: string[] = [];
	let shown = start;
	const dialog: FocusDialogElement = {
		get open() {
			return shown !== 'closed';
		},
		matches: (selector) => selector === ':modal' && shown === 'full',
		show() {
			if (shown === 'full') throw new Error('InvalidStateError');
			calls.push('show');
			shown = 'inPlace';
		},
		showModal() {
			if (shown !== 'closed') throw new Error('InvalidStateError');
			calls.push('showModal');
			shown = 'full';
		},
		close() {
			calls.push('close');
			shown = 'closed';
		}
	};
	return { dialog, calls };
}

describe('showFull', () => {
	it('fills the window from its place, and goes back there', () => {
		const { dialog, calls } = fakeDialog('inPlace');
		expect(showFull(dialog, true)).toBe(true);
		expect(calls).toEqual(['close', 'showModal']);
		expect(showFull(dialog, false)).toBe(true);
		expect(calls).toEqual(['close', 'showModal', 'close', 'show']);
	});

	it('leaves a dialog alone that already shows as asked', () => {
		for (const [start, isFull] of [
			['inPlace', false],
			['full', true]
		] as const) {
			const { dialog, calls } = fakeDialog(start);
			expect(showFull(dialog, isFull)).toBe(false);
			expect(calls).toEqual([]);
		}
	});

	it('shows a dialog in place again that the browser closed', () => {
		const { dialog, calls } = fakeDialog('closed');
		expect(showFull(dialog, false)).toBe(true);
		expect(calls).toEqual(['show']);
	});
});

describe('focusKey', () => {
	const press = {
		key: 'Enter',
		shiftKey: true,
		ctrlKey: false,
		metaKey: false,
		defaultPrevented: false,
		isComposing: false
	};

	it('switches on Cmd or Ctrl with Shift and Enter, either way', () => {
		for (const isFull of [false, true]) {
			expect(focusKey({ ...press, ctrlKey: true }, isFull)).toBe('switch');
			expect(focusKey({ ...press, metaKey: true }, isFull)).toBe('switch');
		}
	});

	it('leaves Enter alone without both keys, and while a word is being composed', () => {
		expect(focusKey(press, false)).toBeNull();
		expect(focusKey({ ...press, shiftKey: false, ctrlKey: true }, false)).toBeNull();
		expect(focusKey({ ...press, ctrlKey: true, isComposing: true }, false)).toBeNull();
	});

	it('leaves on Escape only in the full window, and not when a list took the key', () => {
		const escape = { ...press, key: 'Escape', shiftKey: false };
		expect(focusKey(escape, true)).toBe('leave');
		expect(focusKey(escape, false)).toBeNull();
		expect(focusKey({ ...escape, defaultPrevented: true }, true)).toBeNull();
		expect(focusKey({ ...escape, isComposing: true }, true)).toBeNull();
	});
});

describe('windowFit', () => {
	it('is the part of the screen above the on-screen keyboard', () => {
		expect(windowFit({ offsetTop: 40, height: 420.5, scale: 1 }, 860)).toEqual({
			top: 40,
			height: 420.5
		});
	});

	it('keeps its size while the page is pinched larger', () => {
		expect(windowFit({ offsetTop: 100, height: 430, scale: 2 }, 860)).toEqual({
			top: 0,
			height: 860
		});
	});

	it('is the window where the browser tells no visible part', () => {
		expect(windowFit(null, 800)).toEqual({ top: 0, height: 800 });
	});
});
