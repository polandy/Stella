<!--
  @component
  The photos of a moment being written or edited (docs/dev/02 §2.20): the entry's stored ones and the
  Immich ones it refers to, each with a × that marks it for removal on save, and the ones picked
  since — from the device, or from Immich as references (docs/dev/04 ADR-132). Taking an Immich photo
  off never deletes it in Immich.
-->
<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import ImmichPhotoTile from '#lib/components/immich/ImmichPhotoTile.svelte';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import type { EntryImmichPhoto, LibraryPhoto } from '#lib/immich/library.js';
	import type { Snippet } from 'svelte';
	import PickedPicture from './PickedPicture.svelte';

	interface Props {
		/** The entry's stored photos' ids, oldest first; none on a new moment. */
		photos?: readonly string[];
		/** The Immich photos the entry refers to. */
		immichPhotos?: readonly EntryImmichPhoto[];
		/** Bindable: stored photos marked for removal. */
		removing?: string[];
		/** Bindable: Immich references marked for removal, by asset id. */
		unlinking?: string[];
		/** Bindable: pictures picked on the device, stored on save. */
		files: readonly File[];
		/** Bindable: Immich photos picked, to be referred to on save. */
		linking: readonly LibraryPhoto[];
	}

	let {
		photos = [],
		immichPhotos = [],
		removing = $bindable([]),
		unlinking = $bindable([]),
		files = $bindable(),
		linking = $bindable()
	}: Props = $props();

	const t = useI18n().t;
	const kept = $derived(photos.filter((id) => !removing.includes(id)));
	const keptImmich = $derived(immichPhotos.filter((p) => !unlinking.includes(p.assetId)));
	const keptCount = $derived(kept.length + keptImmich.length);
	const newCount = $derived(files.length + linking.length);
	const marked = $derived(removing.length + unlinking.length);

	const TILE = 'size-20 rounded-control border';
	const NEW_TILE = `${TILE} border-dashed border-primary object-cover`;
</script>

{#snippet tile(picture: Snippet, label: string, onremove: () => void, testId?: string)}
	<li class="relative" data-testid={testId}>
		{@render picture()}
		<button
			type="button"
			class="tap-target absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-card text-fg-muted shadow hover:text-danger"
			aria-label={label}
			title={label}
			onclick={onremove}
		>
			<Icon name="remove" size={14} />
		</button>
	</li>
{/snippet}

{#if keptCount || newCount || marked}
	<div class="flex flex-col gap-2 text-sm" role="group" aria-label={t('journal.edit.photos')}>
		<ul class="flex flex-wrap gap-2 empty:hidden">
			{#each kept as photoId, index (photoId)}
				{#snippet picture()}
					<img src="/media/{photoId}?thumb" alt="" class="{TILE} border-border object-cover" />
				{/snippet}
				{@render tile(
					picture,
					t('journal.edit.removePhoto', { n: index + 1, count: keptCount }),
					() => (removing = [...removing, photoId])
				)}
			{/each}
			{#each keptImmich as photo, index (photo.assetId)}
				{#snippet picture()}
					<ImmichPhotoTile {photo} alt="" link={false} class="{TILE} border-border" />
				{/snippet}
				{@render tile(
					picture,
					t('journal.edit.removePhoto', { n: kept.length + index + 1, count: keptCount }),
					() => (unlinking = [...unlinking, photo.assetId]),
					'editor-immich-photo'
				)}
			{/each}
			{#each files as file, index (file)}
				{#snippet picture()}<PickedPicture {file} class={NEW_TILE} />{/snippet}
				{@render tile(
					picture,
					t('journal.edit.removeNewPhoto', { n: index + 1, count: newCount }),
					() => (files = files.filter((other) => other !== file)),
					'picked-photo'
				)}
			{/each}
			{#each linking as pick, index (pick.id)}
				{#snippet picture()}<img src={pick.thumbnailUrl} alt="" class={NEW_TILE} />{/snippet}
				{@render tile(
					picture,
					t('journal.edit.removeNewPhoto', { n: files.length + index + 1, count: newCount }),
					() => (linking = linking.filter((other) => other.id !== pick.id)),
					'editor-immich-pick'
				)}
			{/each}
		</ul>
		{#each removing as photoId (photoId)}
			<input type="hidden" name="removePhotoIds" value={photoId} />
		{/each}
		{#each unlinking as assetId (assetId)}
			<input type="hidden" name="unlinkImmichAssetIds" value={assetId} />
		{/each}
		{#if marked}
			<div class="flex flex-wrap items-center gap-3">
				<span class="text-fg-subtle" role="status">
					{t('journal.edit.photosRemoved', { count: marked })}
				</span>
				<Button
					variant="ghost"
					type="button"
					onclick={() => {
						removing = [];
						unlinking = [];
					}}
				>
					{t('common.undo')}
				</Button>
			</div>
		{/if}
	</div>
{/if}
