<script lang="ts">
	import Swap from '#lib/components/ui/Swap.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import PrivateMark from '#lib/components/ui/PrivateMark.svelte';
	import Veil from '#lib/components/ui/Veil.svelte';
	import { placeholderFor } from '#lib/privacy/veil.js';
	import { useVeil } from '#lib/privacy/veil.svelte.js';
	import { journalEntryAnchor } from '#lib/people/sections.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import type { ComponentProps } from 'svelte';
	import type { EntryEditing } from './entry-editing.svelte.js';
	import JournalEntryEditor from './JournalEntryEditor.svelte';
	import MomentWith from './MomentWith.svelte';
	import ImmichPhotoTile from '#lib/components/immich/ImmichPhotoTile.svelte';
	import { othersThan, type SubjectFace } from '#lib/story/subjects.js';

	type EditorProps = ComponentProps<typeof JournalEntryEditor>;

	// Only the author gets the pencil and the ×; editing turns the card into the editor in place (docs/dev/02 §2.20).
	let {
		entry,
		contact,
		day,
		today,
		candidates,
		tags,
		immichLibrary,
		editing,
		isPrimary,
		onRemove
	}: {
		entry: EditorProps['entry'] & {
			author: string | null;
			mine: boolean;
			removable: boolean;
			/** Server-rendered, already-safe Markdown (docs/dev/02 §2.5). */
			bodyHtml: string;
			photos: string[];
			subjects: SubjectFace[];
		};
		/** Whose journal it is: the editor saves there, and the photos are of them. */
		contact: { id: string; displayName: string };
		/** The day the entry is under, for the photos' alt text. */
		day: string;
		today: string;
		candidates: EditorProps['candidates'];
		tags: EditorProps['tags'];
		immichLibrary: EditorProps['immichLibrary'];
		/** The page's one editor, which may be on this entry. */
		editing: EntryEditing;
		/** The editor's *Save* is the page's filled button. */
		isPrimary: boolean;
		/** The × was pressed; the page holds the removal back for an undo window. */
		onRemove: (event: SubmitEvent & { currentTarget: HTMLFormElement }) => void;
	} = $props();

	const t = useI18n().t;

	// A private entry's title, text and photos stay blurred until asked for (docs/dev/02 §2.10.1).
	const veil = useVeil();
	const veilId = $derived(`journal:${entry.id}`);
	const titleShown = $derived(entry.visibility !== 'private' || !veil.isVeiled(veilId));

	const isOpen = $derived(editing.isOn(entry.id));

	function toggleEdit() {
		if (isOpen) return void editing.cancel();
		if (entry.visibility === 'private') veil.revealForEdit(veilId);
		editing.start(entry);
	}
</script>

<!-- Its id is where *On this day* lands (docs/dev/02 §2.12.1). -->
<article
	id={journalEntryAnchor(entry.id)}
	tabindex="-1"
	class="scroll-mt-20 rounded-app bg-card p-5 shadow-card"
>
	<div class="mb-2 flex items-center gap-2">
		{#if entry.title && titleShown}
			<h3 class="font-medium text-fg">{entry.title}</h3>
		{/if}
		<!-- No kind chip here to hang the name off, so it says "by" and reads on its own. -->
		{#if entry.mine}
			<span class="text-xs text-fg-subtle">{t('journal.byYou')}</span>
		{:else if entry.author}
			<span class="text-xs text-fg-subtle">
				{t('journal.by', { author: entry.author })}
			</span>
		{/if}
		{#if entry.visibility === 'private'}
			<PrivateMark {veilId} tone="pill" />
		{/if}
		<!-- The gap keeps the 24 px pencil and × from sharing one finger's square on touch (docs/dev/05 §5.9). -->
		<div class="ml-auto flex items-center gap-2 pointer-coarse:gap-5">
			{#if entry.mine}
				<button
					type="button"
					class="tap-target grid size-6 place-items-center text-fg-subtle hover:text-fg"
					aria-label={t('journal.editEntry')}
					title={t('journal.editEntry')}
					aria-expanded={isOpen}
					data-edits={entry.id}
					onclick={toggleEdit}
				>
					<Icon name="write" size={15} />
				</button>
			{/if}
			{#if entry.removable}
				<form method="POST" action="?/delete" onsubmit={onRemove}>
					<input type="hidden" name="id" value={entry.id} />
					<button
						type="submit"
						class="tap-target grid size-6 place-items-center text-fg-subtle hover:text-danger"
						aria-label={t('journal.deleteEntry')}
						title={t('journal.deleteEntry')}
					>
						<Icon name="trash" size={15} />
					</button>
				</form>
			{/if}
		</div>
	</div>
	<MomentWith others={othersThan(entry.subjects, contact.id)} />
	<!-- The entry and its editor glide into each other in place (docs/dev/05 §5.11). -->
	<Swap when={isOpen}>
		{#key editing.current}
			<JournalEntryEditor
				contactId={contact.id}
				{editing}
				{entry}
				{day}
				{today}
				{immichLibrary}
				{candidates}
				{tags}
				{isPrimary}
			/>
		{/key}
		{#snippet otherwise()}
			<Veil id={veilId} isPrivate={entry.visibility === 'private'} label={t('privacy.veil.moment')}>
				{#snippet standIn()}
					{#if entry.title}
						<p class="mb-2 font-medium text-fg">{placeholderFor(entry.title)}</p>
					{/if}
					<p class="whitespace-pre-line text-fg">{placeholderFor(entry.bodyHtml)}</p>
				{/snippet}
				<!-- server-rendered, already-safe Markdown (docs/dev/02 §2.5) -->
				<div class="note-body text-fg">{@html entry.bodyHtml}</div>
			</Veil>
		{/snippet}
	</Swap>

	<!-- While editing, the editor shows the photos. -->
	{#if (entry.photos.length || entry.immichPhotos.length) && !isOpen}
		<!-- The same veil as the text: one tap shows both. -->
		<Veil
			id={veilId}
			isPrivate={entry.visibility === 'private'}
			label={t('privacy.veil.photo')}
			photo
			class="mt-3 w-fit"
		>
			<div class="flex flex-wrap gap-2">
				{#each entry.photos as photoId (photoId)}
					<a
						href="/media/{photoId}"
						target="_blank"
						rel="noreferrer"
						class="block overflow-hidden rounded-app border border-border"
					>
						<img
							src="/media/{photoId}?thumb"
							alt={t('journal.photoAlt', { name: contact.displayName, day })}
							loading="lazy"
							class="h-28 w-28 object-cover transition-transform hover:scale-105"
						/>
					</a>
				{/each}
				{#each entry.immichPhotos as photo (photo.assetId)}
					<ImmichPhotoTile
						{photo}
						alt={t('journal.photoAlt', { name: contact.displayName, day })}
						class="h-28 w-28 rounded-app"
					/>
				{/each}
			</div>
		</Veil>
	{/if}
</article>
