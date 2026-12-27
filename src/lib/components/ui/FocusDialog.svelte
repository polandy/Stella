<!--
  @component
  A form that can fill the window without being drawn anew (docs/dev/05 §5.7): one native `<dialog>`
  around it, shown in its place with `show()` and over the page with `showModal()`, so a field keeps
  its text, caret and undo history. The caller lays the form out by `isFull`.
-->
<script lang="ts">
	import { MOTION } from '#lib/design/tokens.js';
	import { fadeMs } from '#lib/motion/motion.js';
	import { flushSync, untrack, type Snippet } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { focusKey, showFull, windowFit } from './focus-dialog';

	interface Props {
		/** Bindable: over the full window, or in its place in the page. */
		isFull?: boolean;
		/** The dialog's accessible name. */
		label: string;
		/** It shows the other way now: the caller puts the cursor back. */
		onswitched: () => void;
		/** The full window changed its height, as when a keyboard comes up: the caller keeps the cursor in view. */
		onfitted: () => void;
		children: Snippet;
	}
	let { isFull = $bindable(false), label, onswitched, onfitted, children }: Props = $props();

	let dialog: HTMLDialogElement | undefined = $state();
	/** The height it keeps in the page meanwhile, so the page behind does not move. */
	let keptHeight = $state<number | null>(null);
	let fit = $state<{ top: number; height: number } | null>(null);

	const follow = () => (fit = windowFit(window.visualViewport, window.innerHeight));

	/** It fades in where it shows now (docs/dev/05 §5.11). */
	function fadeIn(node: HTMLElement) {
		const duration = fadeMs(prefersReducedMotion.current);
		if (duration)
			node.animate([{ opacity: 0 }, { opacity: 1 }], { duration, easing: MOTION.easing });
	}

	// Before the form is laid out for the window.
	$effect.pre(() => {
		if (!isFull) return;
		keptHeight = untrack(() => dialog?.offsetHeight ?? null);
		follow();
	});

	$effect(() => {
		if (!dialog) return;
		const page = dialog.closest('#content');
		const scrolled = page?.scrollTop ?? 0;
		if (!showFull(dialog, isFull)) return;
		// `show()` focuses the first control and scrolls the page to it.
		if (page) page.scrollTop = scrolled;
		if (!isFull) keptHeight = null;
		fadeIn(dialog);
		untrack(onswitched);
	});

	$effect(() => {
		if (!isFull) return;
		const view = window.visualViewport;
		view?.addEventListener('resize', follow);
		view?.addEventListener('scroll', follow);
		return () => {
			view?.removeEventListener('resize', follow);
			view?.removeEventListener('scroll', follow);
		};
	});

	const height = $derived(isFull ? fit?.height : undefined);
	$effect(() => {
		if (height) untrack(onfitted);
	});

	/** Back in its place at once, for a form about to close: fading out, it would still cover the page. */
	export function leaveNow(): void {
		flushSync(() => (isFull = false));
	}

	// Ahead of an open `@` or `#` list, which takes any Enter.
	function onSwitchKey(event: KeyboardEvent) {
		if (focusKey(event, isFull) !== 'switch') return;
		event.preventDefault();
		event.stopPropagation();
		isFull = !isFull;
	}

	function onLeaveKey(event: KeyboardEvent) {
		if (focusKey(event, isFull) !== 'leave') return;
		event.preventDefault();
		event.stopPropagation();
		isFull = false;
	}
</script>

<div style:min-height={keptHeight === null ? undefined : `${keptHeight}px`}>
	<dialog
		bind:this={dialog}
		open
		aria-label={label}
		data-testid="focus-dialog"
		onkeydowncapture={onSwitchKey}
		onkeydown={onLeaveKey}
		oncancel={(event) => {
			// A file field in the form sends its own `cancel` up here.
			if (event.target !== event.currentTarget) return;
			event.preventDefault();
			isFull = false;
		}}
		onclose={() => {
			// The browser may close it past `cancel`; the form is never gone with it.
			if (!dialog?.open) isFull = false;
		}}
		class="m-0 w-full max-w-none border-0 p-0 text-fg {isFull
			? 'fixed inset-x-0 bottom-auto h-dvh max-h-none overflow-hidden bg-card backdrop:bg-card'
			: 'static overflow-visible bg-transparent'}"
		style:top={isFull && fit ? `${fit.top}px` : undefined}
		style:height={isFull && fit ? `${fit.height}px` : undefined}
	>
		{@render children()}
	</dialog>
</div>

<style>
	/* A notice that follows into the dialog stands below the row of Leave and Save. */
	dialog :global([data-over-modal]) {
		top: 4.5rem;
	}
</style>
