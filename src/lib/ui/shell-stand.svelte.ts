import { isLeftShort, keyboardNow, type Keyboard } from './shell-stand';

interface Listening {
	addEventListener(type: string, listener: () => void): void;
	removeEventListener(type: string, listener: () => void): void;
}

/** The browser surface the watcher reads; injectable so the tests need no DOM. */
export interface ShellStandEnv {
	window: Listening & {
		readonly innerHeight: number;
		readonly scrollY: number;
		scrollTo(to: ScrollToOptions): void;
	};
	visualViewport: (Listening & Pick<VisualViewport, 'offsetTop' | 'height' | 'scale'>) | null;
	document: Listening;
	/** What `100dvh` comes to now. */
	dynamicHeight: () => number;
	isWriting: () => boolean;
	isVisible: () => boolean;
}

interface Shell {
	style: Pick<CSSStyleDeclaration, 'setProperty' | 'removeProperty'>;
}

const HEIGHT = '--shell-height';

const browserEnv = (): ShellStandEnv => ({
	// untested: the browser's own objects; e2e/shell-keyboard.spec.ts runs them.
	window,
	visualViewport: window.visualViewport,
	document,
	// Read off the body (`app.css`), never off the shell: WebKit measures an element just restyled at its old height.
	dynamicHeight: () => parseFloat(getComputedStyle(document.body).minHeight),
	isWriting: () =>
		document.activeElement?.matches('input, textarea, select, [contenteditable]') ?? false,
	isVisible: () => document.visibilityState === 'visible'
});

/** Puts the shell back whenever a keyboard that is gone left it scrolled off or short; returns the stop function. */
export function keepShellStanding(shell: Shell, env: ShellStandEnv = browserEnv()): () => void {
	const { window: win, visualViewport: view, document: doc } = env;
	let keyboard: Keyboard = 'gone';
	let givenHeight: number | null = null;
	const stand = () => {
		const now = keyboardNow({
			view,
			windowHeight: win.innerHeight,
			isWriting: env.isWriting(),
			before: keyboard
		});
		if (now === null) return;
		keyboard = now;
		// A height the window no longer has, after a turn of the device, is as wrong as a short one.
		if (now === 'up' || win.innerHeight !== givenHeight) shell.style.removeProperty(HEIGHT);
		if (now !== 'gone') return;
		if (win.scrollY > 0 || (view?.offsetTop ?? 0) > 0)
			win.scrollTo({ top: 0, left: 0, behavior: 'instant' });
		if (isLeftShort(env.dynamicHeight(), win.innerHeight)) {
			givenHeight = win.innerHeight;
			shell.style.setProperty(HEIGHT, `${givenHeight}px`);
		} else shell.style.removeProperty(HEIGHT);
	};
	const onVisible = () => {
		if (env.isVisible()) stand();
	};
	win.addEventListener('scroll', stand);
	win.addEventListener('resize', stand);
	view?.addEventListener('resize', stand);
	view?.addEventListener('scroll', stand);
	doc.addEventListener('visibilitychange', onVisible);
	return () => {
		win.removeEventListener('scroll', stand);
		win.removeEventListener('resize', stand);
		view?.removeEventListener('resize', stand);
		view?.removeEventListener('scroll', stand);
		doc.removeEventListener('visibilitychange', onVisible);
	};
}
