<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import Sentence from '#lib/components/ui/Sentence.svelte';
	import StreamPersonAdded from '#lib/components/stream/StreamPersonAdded.svelte';
	import StreamRelationship from '#lib/components/stream/StreamRelationship.svelte';
	import StreamWhen from '#lib/components/stream/StreamWhen.svelte';
	import type { StreamTime } from '#lib/stream/days.js';
	import type { StreamRun } from '#lib/stream/runs.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { PageData } from '../../../routes/(app)/$types';

	let {
		run,
		who,
		when,
		members,
		open,
		ontoggle
	}: {
		run: StreamRun<PageData['stream'][number]>;
		/** The actor's name, or *You*. */
		who: string;
		when: (at: number) => StreamTime;
		/** The household's members, for the faces' badges. */
		members: readonly unknown[];
		open: boolean;
		ontoggle: () => void;
	} = $props();

	const t = useTranslate();
	const uid = $props.id();
</script>

<span class="grid size-8 place-items-center rounded-full bg-bg-sunken text-fg-muted">
	<Icon name="people" size={16} />
</span>
<div class="min-w-0">
	<div class="flex flex-wrap items-baseline gap-x-1.5 text-[13px] text-fg-muted">
		<span>
			<Sentence
				slots={['actor']}
				say={(m) =>
					t(run.of === 'relationship' ? 'home.stream.linkedMany' : 'home.stream.addedMany', {
						actor: m.actor,
						self: run.mine,
						count: run.items.length
					})}
			>
				{#snippet part()}<b class="font-semibold text-fg">{who}</b>{/snippet}
			</Sentence>
		</span>
		<StreamWhen time={when(run.items[0].at)} />
	</div>
	<button
		type="button"
		class="tap-target min-h-6 text-xs font-semibold text-primary hover:underline"
		aria-expanded={open}
		aria-controls="{uid}-rows"
		onclick={ontoggle}
	>
		{open ? t('home.stream.hideRun') : t('home.stream.showRun')}
	</button>
	<ul id="{uid}-rows">
		{#if open}
			{#each run.items as item (item.id)}
				<li class="group grid grid-cols-[minmax(32px,auto)_1fr] gap-3 py-2">
					{#if item.kind === 'relationship'}
						<StreamRelationship {item} {who} self={run.mine} time={when(item.at)} {members} />
					{:else if item.kind === 'person'}
						<StreamPersonAdded {item} {who} self={run.mine} time={when(item.at)} {members} />
					{/if}
				</li>
			{/each}
		{/if}
	</ul>
</div>
