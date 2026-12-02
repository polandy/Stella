<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import RemoveButton from '#lib/components/ui/RemoveButton.svelte';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { INPUT } from '../ui/inputs';
	import type { PersonPageData } from './types';

	// The lightbox's gallery actions (docs/dev/02 §2.14): anyone pins; only the adder captions and re-scopes; removal sits last, also for an admin on a shared photo (docs/dev/03 §3.7), undoable (docs/dev/02 §2.23).
	interface Props {
		photo: PersonPageData['gallery'][number];
		/** Who is looking: only the one who added a photo captions, re-scopes or removes it. */
		viewerId: string;
		/** Whose photos these are — the toast names them when the photo is their picture. */
		name: string;
		/** Closes the lightbox the photo is open in, as its removal is held. */
		onclose: () => void;
	}
	let { photo, viewerId, name, onclose }: Props = $props();

	const t = useI18n().t;
</script>

<!-- Anyone who sees the photo may pin it: a favourite is the household's (docs/dev/02 §2.14). -->
<form method="POST" action="?/pinPhoto" class="contents">
	<input type="hidden" name="photoId" value={photo.id} />
	<input type="hidden" name="pinned" value={photo.pinnedAt === null ? 'true' : 'false'} />
	<Button variant="ghost" size="sm" icon="pinned" data-testid="photo-pin">
		{photo.pinnedAt === null ? t('contact.photos.pin') : t('contact.photos.unpin')}
	</Button>
</form>

{#if photo.createdBy === viewerId}
	<form method="POST" action="?/captionPhoto" class="flex flex-1 items-center gap-2">
		<input type="hidden" name="photoId" value={photo.id} />
		<input
			name="caption"
			value={photo.caption ?? ''}
			placeholder={t('contact.photos.captionPlaceholder')}
			aria-label={t('contact.photos.caption')}
			class="min-w-40 flex-1 {INPUT}"
		/>
		<Button variant="secondary" size="sm">{t('common.save')}</Button>
	</form>
	<form method="POST" action="?/setPhotoVisibility" class="contents">
		<input type="hidden" name="photoId" value={photo.id} />
		<input
			type="hidden"
			name="visibility"
			value={photo.visibility === 'private' ? 'shared' : 'private'}
		/>
		<Button variant="ghost" size="sm">
			{photo.visibility === 'private' ? t('contact.photos.share') : t('contact.photos.makePrivate')}
		</Button>
	</form>
{/if}

{#if photo.removable}
	<RemoveButton
		kind="photo"
		id={photo.id}
		action="?/removePhoto"
		fields={{ photoId: photo.id }}
		label={t('common.remove')}
		removed={photo.isAvatar
			? t('contact.photos.removedWorn', { name })
			: t('contact.photos.removed')}
		onremove={onclose}
		class="contents"
	/>
{/if}
