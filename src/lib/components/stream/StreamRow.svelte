<script lang="ts">
	import StreamCirclePhoto from '#lib/components/stream/StreamCirclePhoto.svelte';
	import StreamInteraction from '#lib/components/stream/StreamInteraction.svelte';
	import StreamMoment from '#lib/components/stream/StreamMoment.svelte';
	import StreamNotice from '#lib/components/stream/StreamNotice.svelte';
	import StreamPersonAdded from '#lib/components/stream/StreamPersonAdded.svelte';
	import StreamRelationship from '#lib/components/stream/StreamRelationship.svelte';
	import StreamRunRow from '#lib/components/stream/StreamRun.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { StreamTime } from '#lib/stream/days.js';
	import type { OpenRuns } from '#lib/stream/open-runs.svelte.js';
	import type { StreamRun } from '#lib/stream/runs.js';
	import { savedMomentAnchor } from '#lib/stream/saved-moment.js';
	import type { PageData } from '../../../routes/(app)/$types';

	// One row of Home's stream, drawn by its kind (docs/dev/02 §2.22.2).
	type Item = PageData['stream'][number];
	let {
		item,
		when,
		members,
		timeZone,
		readerId,
		peopleIds,
		openRuns
	}: {
		item: Item | StreamRun<Item>;
		when: (at: number) => StreamTime;
		members: PageData['members'];
		timeZone: string;
		readerId: string;
		/** Whom a notice may link to: the people this reader can see. */
		peopleIds: ReadonlySet<string>;
		openRuns: OpenRuns;
	} = $props();

	const t = useTranslate();
	/** Who did what the row reports: the actor, or *You*. */
	const who = $derived(item.mine ? t('home.you') : item.actor.name);
</script>

<!-- A moment's row is the target of *Moment saved · Show* (`saved-moment.ts`). -->
<article
	id={item.kind === 'moment' ? savedMomentAnchor(item.id) : undefined}
	class="stream-row group relative grid grid-cols-[minmax(32px,auto)_1fr] gap-3 rounded-app px-2.5 py-2.5 transition-colors hover:bg-card"
>
	{#if item.kind === 'moment'}
		<StreamMoment {item} {members} when={when(item.at)} {timeZone} />
	{:else if item.kind === 'run'}
		<StreamRunRow
			run={item}
			{who}
			{when}
			{members}
			open={openRuns.has(item)}
			ontoggle={() => openRuns.toggle(item)}
		/>
	{:else if item.kind === 'person'}
		<StreamPersonAdded {item} {who} self={item.mine} time={when(item.at)} {members} />
	{:else if item.kind === 'interaction'}
		<StreamInteraction {item} {who} self={item.mine} time={when(item.at)} {members} />
	{:else if item.kind === 'circlePhoto'}
		<StreamCirclePhoto {item} {who} self={item.mine} time={when(item.at)} />
	{:else if item.kind === 'notice'}
		<StreamNotice
			content={item.content}
			{who}
			self={item.mine}
			time={when(item.at)}
			{readerId}
			canOpen={(id) => peopleIds.has(id)}
		/>
	{:else}
		<StreamRelationship {item} {who} self={item.mine} time={when(item.at)} {members} />
	{/if}
</article>
