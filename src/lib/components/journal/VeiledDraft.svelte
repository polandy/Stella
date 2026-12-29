<script lang="ts">
	import PrivateMark from '#lib/components/ui/PrivateMark.svelte';
	import Veil from '#lib/components/ui/Veil.svelte';
	import { pickedDayLabel } from '#lib/dates/recent.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { asTyped } from '#lib/mentions/picks.js';
	import { placeholderFor } from '#lib/privacy/veil.js';
	import type { JournalDraft } from '#lib/story/journal-draft.js';
	import type { ComponentProps, Snippet } from 'svelte';
	import type MomentFields from './MomentFields.svelte';

	// A private moment brought back, in place of its form until it is asked for (docs/dev/02 §2.10.1, §2.20).
	let {
		veilId,
		draft,
		day,
		today,
		candidates,
		line
	}: {
		veilId: string;
		draft: JournalDraft;
		day: string;
		today: string;
		candidates: ComponentProps<typeof MomentFields>['candidates'];
		/** What happened, and *Discard*. */
		line: Snippet;
	} = $props();

	const i18n = useI18n();
	const t = i18n.t;
</script>

<div class="flex flex-col gap-3 rounded-app bg-card p-5 shadow-card" data-testid="draft-veiled">
	{@render line()}
	<div class="flex items-center gap-2 text-sm text-fg-muted">
		<span>{pickedDayLabel(i18n, day, today)}</span>
		<PrivateMark tone="pill" />
	</div>
	<Veil id={veilId} isPrivate label={t('privacy.veil.moment')}>
		{#snippet standIn()}
			{#if draft.title}
				<p class="mb-2 font-medium text-fg">{placeholderFor(draft.title)}</p>
			{/if}
			<p class="whitespace-pre-line text-fg">
				{placeholderFor(asTyped(draft.body, candidates))}
			</p>
		{/snippet}
	</Veil>
</div>
