<script lang="ts">
	import FocusDialog from '#lib/components/ui/FocusDialog.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import ImmichLibraryPicker from '#lib/components/immich/ImmichLibraryPicker.svelte';
	import PersonSearchSelect from '#lib/components/people/PersonSearchSelect.svelte';
	import { pickedDayLabel } from '#lib/dates/recent.js';
	import { subjectPool, type SubjectFace } from '#lib/story/subjects.js';
	import { editOf } from '#lib/story/entry-edit.js';
	import { withPicked } from '#lib/story/journal-draft.js';
	import { deserialize } from '$app/forms';
	import { readActionAnswer } from '#lib/undo/submit-action.js';
	import { invalidateAll } from '$app/navigation';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { focusMoment, sayMoment } from '#lib/undo/moment-toast.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { processImage } from '#lib/media/process-image.js';
	import { immichMediaToken } from '#lib/immich/media-url.js';
	import type { EntryImmichPhoto, LibraryPhoto } from '#lib/immich/library.js';
	import { onMount, untrack, type ComponentProps } from 'svelte';
	import type { EntryEditing } from './entry-editing.svelte.js';
	import MomentFields from './MomentFields.svelte';
	import MomentPhotos from './MomentPhotos.svelte';

	// Corrects an entry in place (docs/dev/02 §2.20), the day and audience staying; its author's alone, online only like removing; shared by the journal and Activity card, mounted anew for each edit.
	let {
		contactId,
		editing,
		entry,
		day: dayOfEntry,
		today,
		immichLibrary,
		candidates,
		tags,
		isPrimary = true
	}: {
		/** Whose journal the entry is in — where it is saved. */
		contactId: string;
		/** Holds what is typed here, so *Undo* can bring it back after *Cancel*. */
		editing: EntryEditing;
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
		/** The household's day, so the entry's reads *Today*. */
		today: string;
		/** Whether Immich is on the instance, so photos can be picked from it. */
		immichLibrary: boolean;
		/** Whom the @-picker offers: everyone visible but the person whose journal it is. */
		candidates: ComponentProps<typeof MomentFields>['candidates'];
		tags: ComponentProps<typeof MomentFields>['tags'];
		/** False while another form was opened last: one filled button per view. */
		isPrimary?: boolean;
	} = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const removals = useRemovals();

	// The entry's own fields once the editor is leaving and nothing is edited any more.
	const edit = untrack(() => editing.current ?? editOf(entry));
	const pool = $derived(subjectPool(entry.subjects, candidates, entry.visibility));
	const FIXED = 'inline-flex shrink-0 items-center gap-1 text-xs text-fg-muted';
	let error = $state<string | null>(null);
	let libraryOpen = $state(false);
	let fields: ReturnType<typeof MomentFields> | undefined = $state();
	let focus: ReturnType<typeof FocusDialog> | undefined = $state();
	let isFull = $state(false);

	onMount(() => {
		if (editing.broughtBack !== edit) return;
		editing.broughtBack = null;
		fields?.focusText();
	});

	function link(picked: LibraryPhoto[]) {
		const kept = entry.immichPhotos.filter((p) => !edit.unlinking.includes(p.assetId));
		edit.linking = withPicked(edit.linking, picked, { referred: kept.map((p) => p.assetId) });
	}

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
		while (edit.files.length) {
			const [next] = edit.files;
			let photo;
			try {
				photo = await processImage(next!);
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
			if (result.type === 'success') edit.storedPhotoIds.push(String(result.data?.photoId));
			edit.files = edit.files.slice(1);
		}
		return true;
	}

	/** Refer to the Immich photos picked, all at once, before the text (docs/dev/04 ADR-132). */
	async function storeLinked(): Promise<boolean> {
		if (!edit.linking.length) return true;
		const body = new FormData();
		body.set('id', entry.id);
		for (const pick of edit.linking)
			body.append('tokens', immichMediaToken(pick.thumbnailUrl) ?? '');
		const result = await post('linkImmichPhotos', body);
		if (result.type === 'failure') {
			error = (result.data?.journalError as string | undefined) ?? t('journal.editSaveFailed');
			// Device photos stored just before are the entry's now; show them so.
			await invalidateAll();
			return false;
		}
		if (result.type === 'error') throw new Error();
		const had = new Set(entry.immichPhotos.map((photo) => photo.assetId));
		edit.storedAssetIds.push(...edit.linking.map((pick) => pick.id).filter((id) => !had.has(id)));
		edit.linking = [];
		return true;
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		const form = new FormData(event.currentTarget as HTMLFormElement);
		editing.saving = true;
		error = null;
		const storing = edit.files.length > 0 || edit.linking.length > 0;
		try {
			if (!(await storeAdded()) || !(await storeLinked())) return;
			for (const id of edit.storedPhotoIds) form.append('addedPhotoIds', id);
			for (const id of edit.storedAssetIds) form.append('addedAssetIds', id);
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
			focus?.leaveNow();
			editing.done();
			const setId = result.type === 'success' ? result.data?.changeSetId : null;
			const told = { what: 'edited', entryId: id, setId: setId ? String(setId) : null } as const;
			sayMoment({ removals, t }, told, () => focusMoment(id));
			await invalidateAll();
		} catch {
			error = t('journal.editSaveFailed');
		} finally {
			if (editing.current === edit) editing.saving = false;
		}
	}
</script>

<FocusDialog
	bind:this={focus}
	bind:isFull
	label={t('journal.editEntry')}
	onswitched={() => fields?.resumeText()}
	onfitted={() => fields?.keepTextInView()}
>
	<form
		method="POST"
		action="/contacts/{contactId}/journal?/edit"
		onsubmit={save}
		class={isFull ? 'h-full' : 'flex flex-col gap-3'}
		data-testid="journal-entry-editor"
	>
		<input type="hidden" name="id" value={entry.id} />
		<MomentFields
			bind:this={fields}
			bind:title={edit.title}
			bind:body={edit.body}
			bind:isFull
			names={entry.mentionNames}
			{candidates}
			{tags}
			visibility={entry.visibility}
			{error}
			saving={editing.saving}
			saveLabel={t('journal.saveChanges')}
			{isPrimary}
			{immichLibrary}
			onfiles={(files) => (edit.files = [...edit.files, ...files])}
			onimmich={() => (libraryOpen = true)}
			oncancel={() => void editing.cancel()}
		>
			{#snippet about()}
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
						bind:selectedIds={edit.subjectIds}
						describedBy={edit.subjectIds.length === 1
							? `journal-subjects-hint-${entry.id}`
							: undefined}
						placeholder={t('journal.subjects.add')}
					/>
					{#if edit.subjectIds.length === 1}
						<p id="journal-subjects-hint-{entry.id}" class="text-xs text-fg-muted">
							{t('journal.subjects.lastOne')}
						</p>
					{/if}
				</div>
			{/snippet}
			<!-- Day and audience are the entry's identity, so they are words here, not choices (docs/dev/02 §2.20). -->
			{#snippet day()}
				<span class={FIXED} data-testid="fixed-day">
					<Icon name="calendar" size={13} />{pickedDayLabel(i18n, dayOfEntry, today)}
				</span>
			{/snippet}
			{#snippet photos()}
				<MomentPhotos
					photos={entry.photos}
					immichPhotos={entry.immichPhotos}
					bind:removing={edit.removing}
					bind:unlinking={edit.unlinking}
					bind:files={edit.files}
					bind:linking={edit.linking}
				/>
			{/snippet}
			{#snippet audience()}
				<span class={FIXED} data-testid="fixed-audience">
					<Icon name={entry.visibility === 'shared' ? 'shared' : 'private'} size={13} />
					{entry.visibility === 'shared' ? t('common.shared') : t('common.private')}
				</span>
			{/snippet}
		</MomentFields>
	</form>
</FocusDialog>

{#if immichLibrary}
	<ImmichLibraryPicker bind:open={libraryOpen} day={dayOfEntry} onlink={link} />
{/if}
