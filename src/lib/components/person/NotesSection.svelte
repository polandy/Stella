<script lang="ts">
	import { issueCommand } from '#lib/commands/issue.svelte.js';
	import Button from '#lib/components/ui/Button.svelte';
	import KeptItem from '#lib/components/pwa/KeptItem.svelte';
	import MentionTextarea from '#lib/components/ui/MentionTextarea.svelte';
	import NoteItem from './NoteItem.svelte';
	import Section from '#lib/components/ui/Section.svelte';
	import { enhance } from '#lib/forms/enhance.js';
	import { cardShape } from '#lib/people/empty-cards.js';
	import { sectionAnchor } from '#lib/people/sections.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { asTyped } from '#lib/mentions/picks.js';
	import { keepable } from '#lib/pwa/keepable.js';
	import { isKept, type KeptOf } from '#lib/pwa/outbox.js';
	import { outbox } from '#lib/pwa/outbox.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { removalKey } from '#lib/undo/keys.js';
	import { savedEnhance } from '#lib/undo/saved.js';
	import type { SubmitFunction } from '$app/forms';
	import { onDestroy } from 'svelte';
	import { ulid } from 'ulid';
	import { INPUT } from '../ui/inputs';
	import type { PersonForm, PersonPageData } from './types';

	let {
		data,
		form,
		otherContacts
	}: {
		data: PersonPageData;
		form: PersonForm;
		/** Whom a note can @-mention: everyone visible but this person. */
		otherContacts: PersonPageData['people'];
	} = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const removals = useRemovals();

	// `enhance` keeps the page and any open undo window alive, so each section closes itself here; the story timeline, keyed on the page's story, gets a new touchpoint as a fresh first page.
	let openSection = $state({ note: false });
	type SectionName = keyof typeof openSection;
	// The note's audience narrows whom the @-picker offers (docs/dev/02 §2.20.1).
	let noteVisibility = $state<'shared' | 'private'>('shared');
	let noteBody = $state('');
	let notePinned = $state(false);
	// A typed @Thomas that could be several people keeps saving off until one is picked.
	let noteUnclear = $state(false);
	// Only one note is open for editing at a time.
	let editingNoteId = $state<string | null>(null);

	// Notes kept on the device until sent (docs/dev/02 §2.18), shown first; one can be reopened until it is on its way, saving into the kept copy.
	const keptNotes = $derived(
		outbox.mine.filter(
			(item): item is KeptOf<'note.add'> =>
				isKept(item, 'note.add') && item.command.payload.contactId === data.contact.id
		)
	);
	let editingNote = $state<KeptOf<'note.add'> | null>(null);
	async function editKeptNote(item: KeptOf<'note.add'>) {
		if (!(await outbox.hold(item.command.id))) return;
		void outbox.leaveFor(item, editingNote);
		editingNote = item;
		noteChangeLost = false;
		noteBody = item.command.payload.body;
		noteVisibility = item.command.payload.visibility;
		notePinned = item.command.payload.isPinned;
		openSection.note = true;
	}
	async function stopEditingNote() {
		const item = editingNote;
		editingNote = null;
		noteBody = '';
		notePinned = false;
		if (item) await outbox.release(item.command.id);
	}
	// The kept note went out before the change was saved: the text stays, to be added as a note of its own.
	let noteChangeLost = $state(false);
	let revisingNote = false;
	async function saveKeptNote(item: KeptOf<'note.add'>) {
		if (revisingNote) return;
		revisingNote = true;
		const revised = await outbox
			.revise(
				item.command.id,
				{
					...item.command.payload,
					body: noteBody.trim(),
					visibility: noteVisibility,
					isPinned: notePinned
				},
				ulid()
			)
			.finally(() => (revisingNote = false));
		// Cancelled meanwhile: there is no form left to keep.
		if (editingNote !== item) return;
		editingNote = null;
		if (!revised) {
			noteChangeLost = true;
			return;
		}
		noteBody = '';
		notePinned = false;
		openSection.note = false;
	}
	// Closing the section abandons an edit, so the kept note goes back to waiting.
	$effect(() => {
		if (openSection.note) return;
		noteChangeLost = false;
		if (editingNote) void stopEditingNote();
	});
	onDestroy(() => {
		if (editingNote) void outbox.leave(editingNote.command.id);
	});
	const saved = (name: SectionName) =>
		savedEnhance(removals, t('components.saved'), () => (openSection[name] = false));
	/** What a form saved through the outbox does once Stella took it: say so, then `close`. */
	const savedThen = (close: () => void) => () => {
		removals.notify(t('components.saved'));
		close();
	};
	function clearNote() {
		noteBody = '';
		notePinned = false;
		openSection.note = false;
	}
	// The note form saves through the outbox, keeping the note when Stella cannot take it (docs/dev/02 §2.18).
	const keepNote = $derived(
		keepable(
			{
				toCommand: (form, id) => {
					const body = String(form.get('body') ?? '').trim();
					if (!body) return null;
					return issueCommand({
						id,
						type: 'note.add',
						payload: {
							contactId: data.contact.id,
							body,
							visibility: form.get('visibility') === 'private' ? 'private' : 'shared',
							isPinned: form.get('isPinned') === 'on'
						}
					});
				},
				about: data.contact.displayName,
				errorKey: 'noteError',
				onApplied: savedThen(clearNote),
				onKept: clearNote
			},
			saved('note')
		)
	);
	// While a kept note is open, the form saves into it instead of posting.
	const noteForm: SubmitFunction = (input) => {
		noteChangeLost = false;
		if (!editingNote) return keepNote(input);
		input.cancel();
		void saveKeptNote(editingNote);
	};
	// A note being removed leaves at once; the undo toast can bring it back (docs/dev/02 §2.23).
	const notes = $derived(
		data.notes.filter((note) => !removals.isPending(removalKey('note', note.id)))
	);
	// Nothing noted and nothing waiting to be sent: the card is one line (docs/dev/05 §5.5).
	const holdsSomething = $derived(notes.length > 0 || keptNotes.length > 0);
</script>

<Section
	id={sectionAnchor('notes')}
	title={t('contact.section.notes')}
	count={notes.length}
	addLabel={t('contact.notes.add')}
	empty={cardShape('notes', holdsSomething) === 'line' ? t('contact.notes.none') : undefined}
	error={noteChangeLost ? t('home.outbox.noteChangeLost') : (form?.noteError ?? null)}
	bind:open={openSection.note}
>
	{#if keptNotes.length > 0}
		<ul class="mb-3 flex flex-col gap-2" data-testid="kept-notes">
			{#each keptNotes as item (item.command.id)}
				<li>
					<KeptItem {item} onEdit={() => editKeptNote(item)}>
						<p class="mt-1 whitespace-pre-line text-fg">
							{asTyped(item.command.payload.body, [...otherContacts, data.contact])}
						</p>
					</KeptItem>
				</li>
			{/each}
		</ul>
	{/if}
	{#if notes.length > 0}
		<ul class="flex flex-col gap-3">
			{#each notes as note (note.id)}
				<NoteItem
					{note}
					contactId={data.contact.id}
					candidates={otherContacts}
					editing={editingNoteId === note.id}
					onEdit={() => (editingNoteId = note.id)}
					onDone={() => (editingNoteId = null)}
				/>
			{/each}
		</ul>
	{/if}

	{#snippet editor()}
		<form method="POST" action="?/addNote" use:enhance={noteForm} class="flex flex-col gap-3">
			<MentionTextarea
				bind:value={noteBody}
				bind:unclear={noteUnclear}
				name="body"
				label={t('contact.notes.label')}
				required
				candidates={otherContacts}
				visibility={noteVisibility}
				placeholder={t('contact.notes.placeholder')}
				class="{INPUT} w-full"
			/>
			<div class="flex flex-wrap items-center gap-4 text-sm">
				<label class="flex items-center gap-1.5">
					<input type="checkbox" name="isPinned" bind:checked={notePinned} />
					{t('contact.notes.pin')}
				</label>
				<fieldset class="flex flex-wrap items-center gap-4">
					<legend class="sr-only">{t('common.visibility')}</legend>
					<label class="flex items-center gap-1.5">
						<input type="radio" name="visibility" value="shared" bind:group={noteVisibility} />
						{t('common.shared')}
					</label>
					<label class="flex items-center gap-1.5">
						<input type="radio" name="visibility" value="private" bind:group={noteVisibility} />
						{t('common.private')}
					</label>
				</fieldset>
				<Button variant="primary" size="sm" class="ml-auto" disabled={noteUnclear}>
					{editingNote ? t('common.save') : t('contact.notes.add')}
				</Button>
			</div>
		</form>
	{/snippet}
</Section>
