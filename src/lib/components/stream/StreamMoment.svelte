<script lang="ts">
	import ImmichPhotoTile from '#lib/components/immich/ImmichPhotoTile.svelte';
	import PrivateMark from '#lib/components/ui/PrivateMark.svelte';
	import Veil from '#lib/components/ui/Veil.svelte';
	import StreamFace from '#lib/components/stream/StreamFace.svelte';
	import StreamWhen from '#lib/components/stream/StreamWhen.svelte';
	import { entryDayNote, type StreamTime } from '#lib/stream/days.js';
	import { journalTagHref } from '#lib/hashtags/hashtags.js';
	import { journalEntryHref } from '#lib/people/sections.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import Sentence from '#lib/components/ui/Sentence.svelte';
	import type { PageData } from '../../../routes/(app)/$types';

	/** The moment as the stream's `load` hands it over (`streamForView`). */
	type MomentItem = Extract<PageData['stream'][number], { kind: 'moment' }>;

	// A moment's row cells (docs/dev/02 §2.22.2), a private one veiled (§2.10.1); the page draws the row.
	interface Props {
		item: MomentItem;
		members: readonly unknown[];
		when: StreamTime;
		/** The household's zone, for the day the moment was written on. */
		timeZone: string;
		/** On a tag's page, the tag the person's journal opens filtered by (docs/dev/02 §2.20.2). */
		tag?: string;
	}
	let { item, members, when, timeZone, tag }: Props = $props();

	const journalHref = $derived(
		tag ? journalTagHref(item.anchor.id)(tag) : `/contacts/${item.anchor.id}/journal`
	);
	const entryHref = $derived(journalEntryHref(item.anchor.id, item.id, tag));

	const i18n = useI18n();
	const t = i18n.t;

	const forDay = $derived(entryDayNote(i18n, item.entryDate, item.at, timeZone));
	const actor = $derived(item.mine ? t('home.you') : item.actor.name);
	const everyone = $derived([item.anchor, ...item.others]);
	const slots = $derived(['actor', ...everyone.map((_, index) => `p${index}`)]);
	const listed = (names: string[]) =>
		new Intl.ListFormat(i18n.intlLocale, { type: 'conjunction' }).format(names);
	const say = (marks: Record<string, string>) =>
		item.others.length
			? t('home.stream.wroteAbout', {
					actor: marks.actor!,
					self: item.mine,
					names: listed(everyone.map((_, index) => marks[`p${index}`]!))
				})
			: t('home.stream.wroteIn', { actor: marks.actor!, self: item.mine, owner: marks.p0! });
</script>

<!-- The link spans the row; anything interactive inside sits above it. -->
<a href={entryHref} class="moment-open" aria-label={t('home.stream.openMoment')}></a>
<StreamFace person={item.anchor} others={item.others} row={item} {members} />
<div class="moment-cell min-w-0">
	<div class="flex flex-wrap items-baseline gap-x-1.5 text-[13px] text-fg-muted">
		<span>
			<Sentence {slots} {say}>
				{#snippet part(slot)}
					{#if slot === 'actor'}<b class="font-semibold text-fg">{actor}</b>{:else}{@const person =
							everyone[Number(slot.slice(1))]!}<a
							href={person.id === item.anchor.id ? journalHref : `/contacts/${person.id}/journal`}
							class="font-medium text-fg hover:underline"
						>
							{person.name}
						</a>{/if}
				{/snippet}
			</Sentence>
		</span>
		{#if item.visibility === 'private'}<PrivateMark
				veilId="journal:{item.id}"
				class="text-xs"
			/>{/if}
		{#if forDay}<span class="text-xs text-fg-subtle">{forDay}</span>{/if}
		<StreamWhen time={when} />
	</div>
	<!-- A full-width stream would run a line past 1000 px; ~72 characters
	     keep it readable. -->
	<!-- A private moment's words and photos stay blurred until asked for
	     (docs/dev/02 §2.10.1); one veil id, so a tap shows both. -->
	<Veil
		id="journal:{item.id}"
		isPrivate={item.visibility === 'private'}
		label={t('privacy.veil.moment')}
		text={item.bodyHtml}
		class="mt-1 max-w-[72ch]"
		textClass="text-fg"
	>
		<div class="note-body text-fg">{@html item.bodyHtml}</div>
	</Veil>
	{#if item.photoIds.length || item.immichPhotos.length}
		{@const count = item.photoIds.length + item.immichPhotos.length}
		<Veil
			id="journal:{item.id}"
			isPrivate={item.visibility === 'private'}
			label={t('privacy.veil.photo')}
			photo
			class="mt-2 w-fit"
		>
			<div class="flex flex-wrap gap-1.5">
				{#each item.photoIds as photoId, index (photoId)}
					<a
						href="/media/{photoId}"
						target="_blank"
						rel="noreferrer"
						class="block overflow-hidden rounded-md border border-border"
					>
						<img
							src="/media/{photoId}?thumb"
							alt={t('components.photo.open', { n: index + 1, count })}
							loading="lazy"
							class="size-16 object-cover"
						/>
					</a>
				{/each}
				{#each item.immichPhotos as photo, index (photo.assetId)}
					<ImmichPhotoTile
						{photo}
						alt={t('components.photo.open', { n: item.photoIds.length + index + 1, count })}
						class="size-16 rounded-md border border-border"
					/>
				{/each}
			</div>
		</Veil>
	{/if}
	<!-- Only an interaction lists its people; a moment's are chips in its body. -->
</div>
