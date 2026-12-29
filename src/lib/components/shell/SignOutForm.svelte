<script lang="ts">
	import { reveal } from '#lib/motion/motion.svelte.js';
	import type { Snippet } from 'svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { outbox } from '#lib/pwa/outbox.svelte.js';
	import { deviceDrafts, unsavedDrafts } from '#lib/story/unsaved-drafts.js';
	import Button from '../ui/Button.svelte';

	// Signing out empties the page cache, so with kept moments waiting it asks first: never take the only copy unasked (docs/dev/02 §2.18.1). A moment not saved yet goes with it (§2.20).

	interface Props {
		/** Whose unsaved moments leave the device. */
		memberId: string;
		class?: string;
		/** The sign-out button itself. */
		children: Snippet;
	}
	let { memberId, class: className = '', children }: Props = $props();

	const t = useTranslate();
	let asking = $state(false);
	let form: HTMLFormElement | undefined = $state();

	function onSubmit(event: SubmitEvent) {
		if (asking || outbox.mine.length === 0) return forgetDrafts();
		event.preventDefault();
		asking = true;
	}

	const forgetDrafts = () => unsavedDrafts(deviceDrafts, memberId).forgetAll();

	function signOut() {
		forgetDrafts();
		form?.submit();
	}

	async function discardAndSignOut() {
		await outbox.discardMine();
		signOut();
	}
</script>

<form bind:this={form} method="POST" action="/logout" class={className} onsubmit={onSubmit}>
	{@render children()}
</form>
{#if asking}
	<div
		transition:reveal
		role="alertdialog"
		aria-labelledby="sign-out-unsent"
		class="mt-2 flex flex-col gap-2 rounded-app border border-dashed border-border bg-card p-3 text-sm"
	>
		<p id="sign-out-unsent" class="text-fg">{t('signOut.unsent', { count: outbox.mine.length })}</p>
		<div class="flex flex-wrap gap-1.5">
			<Button variant="primary" size="sm" onclick={signOut}>
				{t('signOut.keep')}
			</Button>
			<Button variant="danger" size="sm" onclick={discardAndSignOut}>{t('signOut.discard')}</Button>
			<Button variant="ghost" size="sm" onclick={() => (asking = false)}>
				{t('common.cancel')}
			</Button>
		</div>
	</div>
{/if}
