import { describe, expect, it } from 'bun:test';
import { keepShellStanding, type ShellStandEnv } from './shell-stand.svelte';

const WINDOW = 1016;
const KEYBOARD = 456;

function setup({ hasView = true } = {}) {
	const windowEvents = new EventTarget();
	const viewEvents = new EventTarget();
	const documentEvents = new EventTarget();
	const scrolls: ScrollToOptions[] = [];
	const properties = new Map<string, string>();
	const state = { dvh: WINDOW, isWriting: false, isVisible: true };
	const win = Object.assign(windowEvents, {
		innerHeight: WINDOW,
		scrollY: 0,
		scrollTo(to: ScrollToOptions) {
			scrolls.push(to);
			win.scrollY = to.top ?? win.scrollY;
			view.offsetTop = 0;
		}
	});
	const view = Object.assign(viewEvents, { offsetTop: 0, height: WINDOW, scale: 1 });
	const shell = {
		style: {
			setProperty: (name: string, value: string) => void properties.set(name, value),
			removeProperty: (name: string) => {
				const was = properties.get(name) ?? '';
				properties.delete(name);
				return was;
			}
		}
	};
	const env: ShellStandEnv = {
		window: win,
		visualViewport: hasView ? view : null,
		document: documentEvents,
		dynamicHeight: () => state.dvh,
		isWriting: () => state.isWriting,
		isVisible: () => state.isVisible
	};
	const stop = keepShellStanding(shell, env);
	return {
		win,
		view,
		state,
		scrolls,
		shell,
		stop,
		height: () => properties.get('--shell-height'),
		openKeyboard() {
			state.isWriting = true;
			view.height = WINDOW - KEYBOARD;
			win.scrollY = KEYBOARD;
			viewEvents.dispatchEvent(new Event('resize'));
		},
		fire: (on: 'window' | 'view' | 'document', type: string) =>
			({ window: windowEvents, view: viewEvents, document: documentEvents })[on].dispatchEvent(
				new Event(type)
			)
	};
}

describe('keepShellStanding', () => {
	it('waits for the keyboard to go, then brings the page back at once', () => {
		const s = setup();
		s.openKeyboard();
		expect(s.scrolls).toEqual([]);
		s.view.height = WINDOW;
		s.fire('view', 'resize');
		expect(s.scrolls).toEqual([{ top: 0, left: 0, behavior: 'instant' }]);
		expect(s.win.scrollY).toBe(0);
	});

	for (const [on, type] of [
		['view', 'resize'],
		['view', 'scroll'],
		['window', 'resize'],
		['window', 'scroll'],
		['document', 'visibilitychange']
	] as const) {
		it(`looks again on the ${on}’s ${type}`, () => {
			const s = setup();
			s.win.scrollY = KEYBOARD;
			s.fire(on, type);
			expect(s.win.scrollY).toBe(0);
		});
	}

	it('leaves the page where Safari scrolls it before the keyboard shows', () => {
		const s = setup();
		s.state.isWriting = true;
		s.win.scrollY = KEYBOARD;
		s.fire('window', 'scroll');
		s.openKeyboard();
		s.fire('view', 'scroll');
		expect(s.scrolls).toEqual([]);
	});

	it('brings back a view left lower than the page', () => {
		const s = setup();
		s.view.offsetTop = KEYBOARD;
		s.fire('view', 'scroll');
		expect(s.view.offsetTop).toBe(0);
	});

	it('scrolls nothing while the shell stands right or is pulled past the top', () => {
		const s = setup();
		s.fire('view', 'resize');
		s.win.scrollY = -40;
		s.fire('window', 'scroll');
		expect(s.scrolls).toEqual([]);
	});

	it('leaves the scroll and a repaired height alone while the page is pinched larger', () => {
		const s = setup();
		s.state.dvh = WINDOW - KEYBOARD;
		s.fire('view', 'resize');
		s.view.scale = 2;
		s.view.offsetTop = 300;
		s.fire('view', 'resize');
		expect(s.height()).toBe('1016px');
		expect(s.scrolls).toEqual([]);
	});

	it('does not act on the way out of the app', () => {
		const s = setup();
		s.win.scrollY = KEYBOARD;
		s.state.isVisible = false;
		s.fire('document', 'visibilitychange');
		expect(s.scrolls).toEqual([]);
	});

	it('gives a shell left as short as the keyboard made it the window’s height', () => {
		const s = setup();
		s.state.dvh = WINDOW - KEYBOARD;
		s.fire('view', 'resize');
		expect(s.height()).toBe('1016px');
	});

	it('lets go of that height once the shell is tall enough by itself', () => {
		const s = setup();
		s.state.dvh = WINDOW - KEYBOARD;
		s.fire('view', 'resize');
		s.state.dvh = WINDOW;
		s.fire('window', 'resize');
		expect(s.height()).toBeUndefined();
	});

	it('lets go of that height while a keyboard is up', () => {
		const s = setup();
		s.state.dvh = WINDOW - KEYBOARD;
		s.fire('view', 'resize');
		s.openKeyboard();
		expect(s.height()).toBeUndefined();
	});

	it('keeps that height through further events while `100dvh` stays short', () => {
		const s = setup();
		s.state.dvh = WINDOW - KEYBOARD;
		s.fire('view', 'resize');
		s.fire('window', 'scroll');
		expect(s.height()).toBe('1016px');
	});

	it('keeps that height when a field is tapped', () => {
		const s = setup();
		s.state.dvh = WINDOW - KEYBOARD;
		s.fire('view', 'resize');
		s.state.isWriting = true;
		s.fire('window', 'scroll');
		expect(s.height()).toBe('1016px');
	});

	it('lets go of a height the window no longer has, with the cursor in a field', () => {
		const s = setup();
		s.state.dvh = WINDOW - KEYBOARD;
		s.fire('view', 'resize');
		s.state.isWriting = true;
		s.win.innerHeight = 744;
		s.view.height = 744;
		s.fire('window', 'resize');
		expect(s.height()).toBeUndefined();
	});

	it('leaves the few pixels of a moving address bar to the browser', () => {
		const s = setup();
		s.state.dvh = WINDOW - 90;
		s.fire('window', 'resize');
		expect(s.height()).toBeUndefined();
	});

	it('works in a browser without a visual viewport', () => {
		const s = setup({ hasView: false });
		s.win.scrollY = KEYBOARD;
		s.fire('window', 'scroll');
		expect(s.win.scrollY).toBe(0);
	});

	it('stops listening', () => {
		const s = setup();
		s.stop();
		s.win.scrollY = KEYBOARD;
		s.fire('view', 'resize');
		s.fire('view', 'scroll');
		s.fire('window', 'resize');
		s.fire('window', 'scroll');
		s.fire('document', 'visibilitychange');
		expect(s.scrolls).toEqual([]);
	});
});
