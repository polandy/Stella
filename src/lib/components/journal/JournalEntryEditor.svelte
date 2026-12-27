<script lang="ts">
	import { FIELD } from '#lib/components/ui/field.js';
	import Button from '#lib/components/ui/Button.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import MentionTextarea from '#lib/components/ui/MentionTextarea.svelte';
	import PersonSearchSelect from '#lib/components/people/PersonSearchSelect.svelte';
	import { subjectPool, type SubjectFace } from '#lib/story/subjects.js';
	import { deserialize } from '$app/forms';
	import { readActionAnswer } from '#lib/undo/submit-action.js';
	import { invalidateAll } from '$app/navigation';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { focusMoment, sayMoment } from '#lib/undo/moment-toast.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { processImage } from '#lib/media/process-image.js';
	import { immichMediaToken } from '#lib/immich/media-url.js';
	import type { EntryImmichPhoto, LibraryPhoto } from '#lib/immich/library.js';
	import type { ComponentProps } from 'svelte';
	import EntryEditorPhotos from './EntryEditorPhotos.svelte';

	// Corrects an entry in place (docs/dev/02 §2.20), the day and audience staying; its author's alone, online only like removing; shared by the journal and Activity card.
	let {
		contactId,
		entry,
		day,
		immichLibrary,
		candidates,
		tags,
		onDone
	}: {
		/** Whose journal the entry is in — where it is saved. */
		contactId: string;
		entry: {
			id: string;
			title: string | null;
			/** The stored body, mention tokens and all. */
			bodyForEdit: string | null;
			/** Whom each mention names, so the field shows them as handles. */
			mentionNames: Record<string, string>;
			visibility: 'shared' | 'private';
			/** Whom it is about that the author sees, the anchor first. */
			subjects: SubjectFace[];
			/** Its photos' ids, oldest first. */
			photos: string[];
			/** The Immich photos it refers to. */
			immichPhotos: EntryImmichPhoto[];
		};
		/** The entry's day, where the Immich picker opens. */
		day: string;
		/** Whether Immich is on the instance, so photos can be picked from it. */
		immichLibrary: boolean;
		/** Whom the @-picker offers: everyone visible but the person whose journal it is. */
		candidates: ComponentProps<typeof MentionTextarea>['candidates'];
		tags: ComponentProps<typeof MentionTextarea>['tags'];
		/** The editor is finished, saved or not. */
		onDone: () => void;
	} = $props();

	const t = useI18n().t;
	const removals = useRemovals();

	// Seeded once; a save reloads the page, which starts the editor afresh.
	// svelte-ignore state_referenced_locally
	let title = $state(entry.title ?? '');
	// svelte-ignore state_referenced_locally
	let body = $state(entry.bodyForEdit ?? '');
	// svelte-ignore state_referenced_locally
	let subjectIds = $state(entry.subjects.map((s) => s.id));
	const pool = $derived(subjectPool(entry.subjects, candidates, entry.visibility));
	let saving = $state(false);
	let unclear = $state(false);
	let error = $state<string | null>(null);

	// Photos marked for removal go on save; Cancel keeps them.
	let removing = $state<string[]>([]);
	let unlinking = $state<string[]>([]);
	let added = $state<{ file: File; url: string }[]>([]);
	let linking = $state<LibraryPhoto[]>([]);
	// Stored on the entry before its text, so the edit names them for its *Undo* (docs/dev/02 §2.23).
	const storedPhotoIds: string[] = [];
	const storedAssetIds: string[] = [];

	async function post(action: string, body: FormData) {
		const res = await fetch(`/contacts/${contactId}/journal?/${action}`, {
			method: 'POST',
			body,
			headers: { 'x-sveltekit-action': 'true' }
		});
		return readActionAnswer(deserialize(await res.text()));
	}

	/** One at a time before the text, so a refused picture stops the save with its reason; those stored by then stay. */
	async function storeAdded(): Promise<boolean> {
		while (added.length) {
			const [next] = added;
			let photo;
			try {
				photo = await processImage(next!.file);
			} catch {
				error = t('journal.uploadFailed');
				return false;
			}
			const body = new FormData();
			body.set('id', entry.id);
			body.set('image', photo.image, 'image.jpg');
			body.set('thumb', photo.thumb, 'thumb.jpg');
			body.set('width', String(photo.width));
			body.set('height', String(photo.height));
			if (photo.takenAt) body.set('takenAt', photo.takenAt);
			const result = await post('addPhoto', body);
			if (result.type === 'failure') {
				error = (result.data?.journalError as string | undefined) ?? t('journal.uploadFailed');
				await invalidateAll();
				return false;
			}
			if (result.type === 'error') throw new Error();
			if (result.type === 'success') storedPhotoIds.push(String(result.data?.photoId));
			URL.revokeObjectURL(next!.url);
			added = added.slice(1);
		}
		return true;
	}

	/** Refer to the Immich photos picked, all at once, before the text (docs/dev/04 ADR-132). */
	async function storeLinked(): Promise<boolean> {
		if (!linking.length) return true;
		const body = new FormData();
		body.set('id', entry.id);
		for (const pick of linking) body.append('tokens', immichMediaToken(pick.thumbnailUrl) ?? '');
		const result = await post('linkImmichPhotos', body);
		if (result.type === 'failure') {
			error = (result.data?.journalError as string | undefined) ?? t('journal.editSaveFailed');
			// Device photos stored just before are the entry's now; show them so.
			await invalidateAll();
			return false;
		}
		if (result.type === 'error') throw new Error();
		const had = new Set(entry.immichPhotos.map((photo) => photo.assetId));
		storedAssetIds.push(...linking.map((pick) => pick.id).filter((id) => !had.has(id)));
		linking = [];
		return true;
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		const form = new FormData(event.currentTarget as HTMLFormElement);
		saving = true;
		error = null;
		const storing = added.length > 0 || linking.length > 0;
		try {
			if (!(await storeAdded()) || !(await storeLinked())) return;
			for (const id of storedPhotoIds) form.append('addedPhotoIds', id);
			for (const id of storedAssetIds) form.append('addedAssetIds', id);
			const { id } = entry;
			const result = await post('edit', form);
			// A refusal says why — a namesake to pick, say (docs/dev/02 §2.2.3) — and keeps the text.
			if (result.type === 'failure') {
				error = (result.data?.journalError as string | undefined) ?? t('journal.editSaveFailed');
				// The photos stored before it are the entry's now; show them so.
				if (storing) await invalidateAll();
				return;
			}
			if (result.type === 'error') throw new Error();
			onDone();
			const setId = result.type === 'success' ? result.data?.changeSetId : null;
			const told = { what: 'edited', entryId: id, setId: setId ? String(setId) : null } as const;
			sayMoment({ removals, t }, told, () => focusMoment(id));
			await invalidateAll();
		} catch {
			error = t('journal.editSaveFailed');
		} finally {
			saving = false;
		}
	}
</script>

<form
	method="POST"
	action="/contacts/{contactId}/journal?/edit"
	onsubmit={save}
	class="flex flex-col gap-3"
	data-testid="journal-entry-editor"
>
	<input type="hidden" name="id" value={entry.id} />
	<FormError message={error} />
	<div class="flex flex-col gap-1 text-sm">
		<label for="journal-subjects-{entry.id}" class="text-fg-muted">
			{t('journal.subjects.label')}
		</label>
		<PersonSearchSelect
			id="journal-subjects-{entry.id}"
			people={pool}
			name="subjectIds"
			multiple
			min={1}
			bind:selectedIds={subjectIds}
			describedBy={subjectIds.length === 1 ? `journal-subjects-hint-${entry.id}` : undefined}
			placeholder={t('journal.subjects.add')}
		/>
		{#if subjectIds.length === 1}
			<p id="journal-subjects-hint-{entry.id}" class="text-xs text-fg-muted">
				{t('journal.subjects.lastOne')}
			</p>
		{/if}
	</div>
	<label class="flex flex-col gap-1 text-sm">
		<span class="text-fg-muted">{t('journal.titleOptional')}</span>
		<input
			name="title"
			bind:value={title}
			placeholder={t('journal.titlePlaceholder')}
			class="{FIELD} px-3 py-2"
		/>
	</label>
	<MentionTextarea
		name="body"
		label={t('journal.entry')}
		rows={5}
		required
		bind:value={body}
		bind:unclear
		names={entry.mentionNames}
		{candidates}
		{tags}
		visibility={entry.visibility}
		placeholder={t('journal.bodyPlaceholder')}
		class="{FIELD} w-full px-3 py-2"
	/>
	<EntryEditorPhotos
		photos={entry.photos}
		immichPhotos={entry.immichPhotos}
		{day}
		{immichLibrary}
		bind:removing
		bind:unlinking
		bind:added
		bind:linking
	/>
	<div class="flex items-center gap-3">
		<Button variant="primary" disabled={saving || unclear}>
			{saving ? t('common.saving') : t('journal.saveChanges')}
		</Button>
		<Button variant="ghost" type="button" onclick={onDone}>
			{t('common.cancel')}
		</Button>
	</div>
</form>
