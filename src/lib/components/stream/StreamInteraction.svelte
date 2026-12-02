<script lang="ts">
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import PrivateMark from '#lib/components/ui/PrivateMark.svelte';
	import Veil from '#lib/components/ui/Veil.svelte';
	import StreamFace from '#lib/components/stream/StreamFace.svelte';
	import StreamWhen from '#lib/components/stream/StreamWhen.svelte';
	import { KIND_PRESENTATION } from '#lib/story/interaction-kinds.js';
	import type { StreamTime } from '#lib/stream/days.js';
	import Sentence from '#lib/components/ui/Sentence.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { PageData } from '../../../routes/(app)/$types';

	/** The stream item as Home's `load` hands it over. */
	type Item = Extract<PageData['stream'][number], { kind: 'interaction' }>;

	// A logged contact's row cells (docs/dev/02 §2.22.2), its title veiled when private (§2.10.1).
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
	const kind = $derived(KIND_PRESENTATION[item.interactionKind]);
</script>

<StreamFace person={item.subject} row={item} {members} />
<div class="min-w-0">
	<div class="flex flex-wrap items-baseline gap-x-1.5 text-[13px] text-fg-muted">
		<span>
			<Sentence
				slots={['actor', 'kind', 'person']}
				say={(m) =>
					t('home.stream.logged', { actor: m.actor, self, kind: m.kind, person: m.person })}
			>
				{#snippet part(slot)}
					{#if slot === 'actor'}<b class="font-semibold text-fg">
							{who}
						</b>{:else if slot === 'kind'}<span
							class="inline-flex items-center gap-1 font-semibold text-fg"
						>
							<span style="color:{kind.accent}"><Icon name={kind.icon} size={12} /></span>{t(
								kind.label
							)}
						</span>{:else}<a
							href="/contacts/{item.subject.id}"
							class="font-medium text-fg hover:underline"
						>
							{item.subject.name}
						</a>{/if}
				{/snippet}
			</Sentence>
		</span>
		{#if item.visibility === 'private'}<PrivateMark
				veilId="interaction:{item.id}"
				class="text-[11px]"
			/>{/if}
		<StreamWhen {time} />
	</div>
	{#if item.title}
		<Veil
			id="interaction:{item.id}"
			isPrivate={item.visibility === 'private'}
			label={t('privacy.veil.interaction')}
			text={item.title}
			class="mt-0.5"
			textClass="text-sm text-fg"
		>
			<p class="text-sm text-fg">{item.title}</p>
		</Veil>
	{/if}
	{#if item.participants.length}
		<div class="mt-1.5 flex flex-wrap gap-1.5">
			{#each item.participants as m (m.id)}
				<a
					href="/contacts/{m.id}"
					class="inline-flex items-center gap-1.5 rounded-full bg-bg-sunken py-0.5 pr-2 pl-1 text-xs text-fg-muted hover:text-fg"
				>
					<Avatar id={m.id} name={m.name} avatarPhotoId={m.avatarPhotoId} size={18} />{m.name}
				</a>
			{/each}
		</div>
	{/if}
</div>
