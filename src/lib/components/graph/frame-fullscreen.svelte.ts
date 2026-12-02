import { dismissesFullscreenOnDrag, leavesOverlayOn } from '#lib/ui/fullscreen.js';
import { scrollingAncestor } from '#lib/ui/keep-place.js';

/** Full screen for the explorer's frame, whichever way this device supports it. */
export interface FrameFullscreen {
	/** Whether this device gets the app-level overlay instead of the browser's own. */
	readonly usesCss: boolean;
	/** Whether a full-screen button is offered at all. */
	readonly available: boolean;
	readonly on: boolean;
	toggle(): Promise<void>;
}

// Mouse uses the Fullscreen API; iPadOS/iOS Safari (`dismissesFullscreenOnDrag`) gets a fixed overlay left only by the button or Escape, since Safari dismisses a native one on a drag; not a modal, as nothing behind it is inert; without either the button is absent.
export function frameFullscreen(getFrame: () => HTMLElement): FrameFullscreen {
	const usesCssFullscreen = typeof window !== 'undefined' && dismissesFullscreenOnDrag(navigator);
	let canFullscreen = $state(false);
	let fullscreen = $state(false);
	const syncFullscreen = () => (fullscreen = document.fullscreenElement === getFrame());

	async function toggleFullscreen() {
		if (usesCssFullscreen) {
			fullscreen = !fullscreen;
			return;
		}
		const frame = getFrame();
		try {
			if (document.fullscreenElement === frame) await document.exitFullscreen();
			else await frame.requestFullscreen();
		} catch (error) {
			console.error('Could not switch full screen', error);
		}
	}

	// An effect, not onMount: it runs in the browser only, so a button only the client renders would mismatch on hydration.
	$effect(() => {
		canFullscreen = usesCssFullscreen || document.fullscreenEnabled;
		if (usesCssFullscreen) return;
		document.addEventListener('fullscreenchange', syncFullscreen);
		return () => document.removeEventListener('fullscreenchange', syncFullscreen);
	});

	// `document.body` never scrolls here, so the overlay locks whichever ancestor actually scrolls.
	$effect(() => {
		if (!usesCssFullscreen || !fullscreen) return;
		const scroller = scrollingAncestor<HTMLElement>(getFrame());
		if (!scroller) return;
		const previous = scroller.style.overflow;
		scroller.style.overflow = 'hidden';
		return () => {
			scroller.style.overflow = previous;
		};
	});

	// Heard on the window so inner handlers take Escape first: Svelte delegates `onkeydown` to the root.
	$effect(() => {
		if (!usesCssFullscreen || !fullscreen) return;
		const frame = getFrame();
		const onKeydown = (event: KeyboardEvent) => {
			const from = event.target;
			const inOverlay = from === document.body || (from instanceof Node && frame.contains(from));
			if (!inOverlay || !leavesOverlayOn(event)) return;
			event.preventDefault();
			fullscreen = false;
		};
		window.addEventListener('keydown', onKeydown);
		return () => window.removeEventListener('keydown', onKeydown);
	});

	return {
		usesCss: usesCssFullscreen,
		get available() {
			return canFullscreen;
		},
		get on() {
			return fullscreen;
		},
		toggle: toggleFullscreen
	};
}
