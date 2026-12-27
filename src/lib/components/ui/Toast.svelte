<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { toastHost } from './toast-host';

	// The toast region (docs/dev/05 §5.7): polite, no `status` role; the window holds while pointer or focus is inside (WCAG 2.2.1), so Undo never races the clock.
	const removals = useRemovals();
	const t = useTranslate();

	let hovered = false;
	let focused = false;
	function follow(next: { hovered?: boolean; focused?: boolean }) {
		hovered = next.hovered ?? hovered;
		focused = next.focused ?? focused;
		if (hovered || focused) removals.hold();
		else removals.release();
	}
	function onFocusOut(event: FocusEvent) {
		if (region?.contains(event.relatedTarget as Node | null)) return;
		follow({ focused: false });
	}

	// A leaving toast takes pointer or focus without a reliable `pointerleave` or `focusout`, so the reader's place is asked anew.
	let region: HTMLDivElement | undefined = $state();
	$effect(() => {
		void removals.snapshot;
		if (!region) return;
		follow({ hovered: region.matches(':hover'), focused: region.contains(document.activeElement) });
	});

	// Only the sign-in notice follows into a dialog; `pre`, so the live region has moved before its text arrives.
	let home: HTMLDivElement | undefined = $state();
	const signIn = $derived(removals.snapshot.notices.some((notice) => notice.link?.newTab));
	$effect.pre(() => {
		if (!signIn || !home || !region) return;
		const [base, moving] = [home, region];
		const moveTo = (host: Element) => {
			if (moving.parentElement === host) return;
			host.appendChild(moving);
			moving.toggleAttribute('data-over-modal', host !== base);
		};
		const place = () => moveTo(toastHost<Element>(document, base));
		const watch = new MutationObserver(place);
		watch.observe(document.body, { subtree: true, childList: true, attributeFilter: ['open'] });
		place();
		return () => {
			watch.disconnect();
			moveTo(base);
		};
	});
</script>

<div class="contents" bind:this={home}>
	<div
		class="pointer-events-none fixed bottom-20 left-4 z-30 flex max-w-[calc(100vw-2rem)] flex-col gap-2 data-over-modal:top-4 data-over-modal:bottom-auto md:bottom-4 md:left-[17rem]"
		role="region"
		aria-label={t('components.toasts')}
		aria-live="polite"
		data-testid="toasts"
		bind:this={region}
		onpointerenter={() => follow({ hovered: true })}
		onpointerleave={() => follow({ hovered: false })}
		onfocusin={() => follow({ focused: true })}
		onfocusout={onFocusOut}
	>
		{#each removals.snapshot.removals as removal (removal.key)}
			<div class="toast" data-testid="toast-undo">
				<span class="pl-2">{removal.label}</span>
				{#if removal.offer}
					<Button variant="primary" size="sm" onclick={() => removals.accept(removal.key)}>
						{removal.offer.label}
					</Button>
				{/if}
				<Button variant="secondary" size="sm" onclick={() => removals.undo(removal.key)}>
					{t('common.undo')}
				</Button>
			</div>
		{/each}
		{#each removals.snapshot.notices as notice (notice.id)}
			{#if notice.undoable}
				{@const waits = notice.canTakeBack?.() === false}
				<div class="toast" data-testid="toast-undo">
					<span class="pl-2">{notice.text}</span>
					{#if notice.action}
						<Button variant="primary" size="sm" onclick={() => removals.act(notice.id)}>
							{notice.action}
						</Button>
					{/if}
					<Button
						variant="secondary"
						size="sm"
						data-notice-undo={notice.id}
						disabled={waits}
						title={waits ? t('undo.needsConnection') : undefined}
						onclick={() => removals.takeBack(notice.id)}
					>
						{t('common.undo')}
					</Button>
					{#if notice.link}
						<Button variant="secondary" size="sm" href={notice.link.href}>
							{notice.link.label}
						</Button>
					{/if}
				</div>
			{:else if notice.link}
				<div class="toast" data-testid="toast-notice">
					<span class="pl-2">{notice.text}</span>
					<Button
						variant="secondary"
						size="sm"
						href={notice.link.href}
						target={notice.link.newTab ? '_blank' : undefined}
					>
						{notice.link.label}
					</Button>
				</div>
			{:else}
				<div class="toast" data-testid="toast-notice">
					<span class="px-2">{notice.text}</span>
				</div>
			{/if}
		{/each}
	</div>
</div>

<style>
	.toast {
		pointer-events: auto;
		display: flex;
		align-items: center;
		gap: 0.75rem;
		border-radius: var(--radius-app);
		border: 1px solid var(--border);
		background: var(--card);
		padding: 0.375rem 0.375rem 0.375rem 0.5rem;
		font-size: 0.875rem;
		color: var(--fg);
		box-shadow: var(--shadow-pop);
		animation: toast-in 160ms ease-out;
	}
	@keyframes toast-in {
		from {
			opacity: 0;
			transform: translateY(0.5rem);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.toast {
			animation: none;
		}
	}
</style>
