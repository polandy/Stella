<script lang="ts">
	import StreamFace from '#lib/components/stream/StreamFace.svelte';
	import StreamWhen from '#lib/components/stream/StreamWhen.svelte';
	import { relationshipRowLabel } from '#lib/relationships/labels.js';
	import type { StreamTime } from '#lib/stream/days.js';
	import Sentence from '#lib/components/ui/Sentence.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { PageData } from '../../../routes/(app)/$types';

	/** The stream item as Home's `load` hands it over. */
	type Item = Extract<PageData['stream'][number], { kind: 'relationship' }>;

	let {
		item,
		who,
		self,
		time,
		members
	}: {
		item: Item;
		/** The actor's name, or *You*. */
		who: string;
		/** Whether the actor is the reader: the sentence says *you* in the second person. */
		self: boolean;
		/** When it happened, as the stream says it. */
		time: StreamTime;
		/** The household's members, for the face's badge. */
		members: readonly unknown[];
	} = $props();

	const t = useTranslate();
</script>

<StreamFace person={item.from} row={item} {members} />
<div class="min-w-0">
	<div class="flex flex-wrap items-baseline gap-x-1.5 text-[13px] text-fg-muted">
		<span>
			<Sentence
				slots={['actor', 'from', 'to']}
				say={(m) =>
					t('home.stream.linked', {
						actor: m.actor,
						self,
						from: m.from,
						relation: relationshipRowLabel(t, item),
						to: m.to
					})}
			>
				{#snippet part(slot)}
					{#if slot === 'actor'}<b class="font-semibold text-fg">{who}</b>{:else}{@const person =
							slot === 'from' ? item.from : item.to}<a
							href="/contacts/{person.id}"
							class="font-medium text-fg hover:underline"
						>
							{person.name}
						</a>{/if}
				{/snippet}
			</Sentence>
		</span>
		<span
			class="rounded bg-link/16 px-1.5 text-[10px] font-semibold tracking-wide text-fg uppercase"
		>
			{t('home.stream.relationship')}
		</span>
		<StreamWhen {time} />
	</div>
</div>
