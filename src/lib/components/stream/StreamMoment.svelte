<script lang="ts">
	import ImmichPhotoTile from '#lib/components/immich/ImmichPhotoTile.svelte';
	import PrivateMark from '#lib/components/ui/PrivateMark.svelte';
	import Veil from '#lib/components/ui/Veil.svelte';
	import StreamFace from '#lib/components/stream/StreamFace.svelte';
	import StreamWhen from '#lib/components/stream/StreamWhen.svelte';
	import type { StreamTime } from '#lib/stream/days.js';
	import { journalTagHref } from '#lib/hashtags/hashtags.js';
	import { journalEntryHref } from '#lib/people/sections.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { listSentence, segmentsOf } from '#lib/i18n/linked.js';
	import type { PageData } from '../../../routes/(app)/$types';

	/** The moment as the stream's `load` hands it over (`streamForView`). */
	type MomentItem = Extract<PageData['stream'][number], { kind: 'moment' }>;

	/*
	 * A moment in a stream (docs/dev/02 §2.22.2): who wrote it in whose journal, its words and photos,
	 * a private one veiled (§2.10.1). The row's cells, for Home and a tag's page alike; the page
	 * draws the row around them.
	 */
	interface Props {
		item: MomentItem;
		members: readonly unknown[];
		when: StreamTime;
		/** On a tag's page, the tag the person's journal opens filtered by (docs/dev/02 §2.20.2). */
		tag?: string;
	}
	let { item, members, when, tag }: Props = $props();

	const journalHref = $derived(
		tag ? journalTagHref(item.anchor.id)(tag) : `/contacts/${item.anchor.id}/journal`
	);
	const entryHref = $derived(journalEntryHref(item.anchor.id, item.id, tag));

	const i18n = useI18n();
	const t = i18n.t;

	// A moment about several people names them all: *You wrote about Markus, Sandra and Lea*.
	const aboutAll = $derived(
		segmentsOf(
			listSentence(
				[item.anchor, ...item.others].map((p) => ({ id: p.id, displayName: p.name })),
				(names) => new Intl.ListFormat(i18n.intlLocale, { type: 'conjunction' }).format(names),
				(names) => names
			)
		)
	);
</script>

<!-- The whole row opens the moment: this link spans it, and what is interactive inside
     (names, photos, chips, the veil) sits above it. -->
<a href={entryHref} class="moment-open" aria-label={t('home.stream.openMoment')}></a>
<StreamFace person={item.anchor} others={item.others} row={item} {members} />
<div class="moment-cell min-w-0">
	<div class="flex flex-wrap items-baseline gap-x-1.5 text-[13px] text-fg-muted">
		<b class="font-semibold text-fg">{item.mine ? t('home.you') : item.actor.name}</b>
		{#if item.others.length}
			<span>{t('home.stream.wroteAbout')}</span>
			<span>
				{#each aboutAll as segment}{#if 'person' in segment}<a
							href={segment.person.id === item.anchor.id
								? journalHref
								: `/contacts/${segment.person.id}/journal`}
							class="font-medium text-fg hover:underline"
						>
							{segment.person.name}
						</a>{:else}{segment.text}{/if}{/each}
			</span>
		{:else}
			<span>{t('home.stream.wroteIn')}</span>
			<span>
				<a href={journalHref} class="font-medium text-fg hover:underline">{item.anchor.name}</a>{t(
					'home.stream.wroteInJournal'
				)}
			</span>
		{/if}
		{#if item.visibility === 'private'}<PrivateMark
				veilId="journal:{item.id}"
				class="text-[11px]"
			/>{/if}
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
	<!-- The people a moment mentions are chips in its body already; only an
	     interaction, whose participants the text does not name, lists them. -->
</div>
