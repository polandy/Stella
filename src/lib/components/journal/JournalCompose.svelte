<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import { goto, preloadData } from '$app/navigation';
	import { issueCommand } from '#lib/commands/issue.svelte.js';
	import ImmichLibraryPicker from '#lib/components/immich/ImmichLibraryPicker.svelte';
	import DayPill from '#lib/components/ui/DayPill.svelte';
	import FocusDialog from '#lib/components/ui/FocusDialog.svelte';
	import ShareSwitch from '#lib/components/ui/ShareSwitch.svelte';
	import { enhance } from '#lib/forms/enhance.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { pickedTokens, SENT_IMMICH_LIMIT } from '#lib/immich/library-pick.js';
	import { processImage } from '#lib/media/process-image.js';
	import { reveal } from '#lib/motion/motion.svelte.js';
	import { keepable } from '#lib/pwa/keepable.js';
	import type { KeptPhoto } from '#lib/pwa/outbox.js';
	import {
		broughtBack,
		EMPTY_DRAFT,
		isWorthUndo,
		withPicked,
		type JournalDraft
	} from '#lib/story/journal-draft.js';
	import { joinedMoment, type OwnMoment } from '#lib/story/same-day.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { onMount, tick, untrack, type ComponentProps } from 'svelte';
	import { ulid } from 'ulid';
	import { discardedDrafts, openJournal } from './discarded.js';
	import MomentFields from './MomentFields.svelte';
	import MomentPhotos from './MomentPhotos.svelte';

	// A new moment on the journal page (docs/dev/02 §2.20); mounted for the page's whole visit and shown while `open`.
	let {
		open,
		contact,
		candidates,
		tags,
		today,
		ownMoments,
		immichLibrary,
		error,
		isPrimary,
		onReopen,
		onClose
	}: {
		open: boolean;
		/** Whose journal the moment goes into. */
		contact: { id: string; displayName: string };
		/** Whom the @-picker offers: everyone visible but the person whose journal it is. */
		candidates: ComponentProps<typeof MomentFields>['candidates'];
		tags: ComponentProps<typeof MomentFields>['tags'];
		today: string;
		/** The reader's moments about this person alone, one of which a new one may join. */
		ownMoments: readonly OwnMoment[];
		/** A photo can come from Immich beside an upload (docs/dev/02 §2.24.9). */
		immichLibrary: boolean;
		/** The save action's refusal, when the form posted without JavaScript or was refused. */
		error: string | null | undefined;
		isPrimary: boolean;
		/** *Undo* brought a cancelled moment back; the page shows the form. */
		onReopen: () => void;
		/** The moment was saved, kept or cancelled; the page closes the form. */
		onClose: () => void;
	} = $props();

	const t = useI18n().t;
	const removals = useRemovals();

	let draft = $state<JournalDraft>({ ...EMPTY_DRAFT });
	let saving = $state(false);
	let uploadError = $state<string | null>(null);
	let fields: ReturnType<typeof MomentFields> | undefined = $state();
	let focus: ReturnType<typeof FocusDialog> | undefined = $state();
	let isFull = $state(false);

	const day = $derived(draft.day ?? today);
	const joins = $derived(joinedMoment(ownMoments, { day, visibility: draft.visibility }) !== null);
	// Immich picks travel as references with signed tokens in the command (ADR-132).
	const immichTokens = $derived(pickedTokens([], draft.linking));
	let libraryOpen = $state(false);

	// The button that opened the form is out of sight, so the cursor goes to the text.
	$effect(() => {
		if (!open || !fields) return;
		// Once, as it opens: the call reads the text, and following that would move the cursor at each key.
		untrack(fields.focusText);
	});

	function finish() {
		focus?.leaveNow();
		draft = { ...EMPTY_DRAFT };
		uploadError = null;
		onClose();
	}

	function cancel() {
		const left = draft;
		finish();
		if (isWorthUndo(left)) offer(left);
	}

	function offer(left: JournalDraft) {
		removals.notify(t('composer.discarded'), () => void bringBack(left));
	}

	async function bringBack(left: JournalDraft) {
		const { id } = contact;
		const way = { flush: () => removals.flush(), preloadData, goto };
		const isBack = await discardedDrafts
			.give(id, left, () => openJournal(way, id))
			.catch(() => false);
		// The page could not be opened, or a save is on its way: the text stays on offer.
		if (!isBack) offer(left);
	}

	onMount(() =>
		discardedDrafts.place(
			untrack(() => contact.id),
			(left) => {
				if (saving) return false;
				draft = broughtBack(left, draft);
				onReopen();
				void tick().then(() => fields?.focusText());
				return true;
			}
		)
	);

	// Saved as a command through the outbox, in reach or not (docs/dev/02 §2.18.1, ADR-076), photos processed first (downscaled, location stripped); kept on the device when Stella cannot take it, shown above the timeline until sent; without JavaScript the form posts to its action.
	const save = $derived(
		keepable(
			{
				toCommand: (form, id) => {
					const body = String(form.get('body') ?? '').trim();
					if (!body) return null;
					return issueCommand({
						id,
						type: 'journal.write',
						payload: {
							contactId: contact.id,
							entryDate: day,
							title: draft.title.trim() || null,
							body,
							visibility: draft.visibility,
							...(immichTokens.length ? { immichTokens: [...immichTokens] } : {})
						}
					});
				},
				about: contact.displayName,
				errorKey: 'journalError',
				photos: async () => {
					try {
						const photos: KeptPhoto[] = [];
						for (const file of draft.files)
							photos.push({ id: ulid(), ...(await processImage(file)) });
						return photos;
					} catch {
						uploadError = t('journal.uploadFailed');
						return null;
					}
				},
				onApplied: finish,
				onKept: finish
			},
			() => {}
		)
	);
	const submit: SubmitFunction = async (input) => {
		saving = true;
		uploadError = null;
		try {
			return await save(input);
		} finally {
			saving = false;
		}
	};
</script>

{#if open}
	<div transition:reveal>
		<FocusDialog
			bind:this={focus}
			bind:isFull
			label={t('journal.newEntry')}
			onswitched={() => fields?.resumeText()}
			onfitted={() => fields?.keepTextInView()}
		>
			<form
				method="POST"
				action="?/save"
				enctype="multipart/form-data"
				use:enhance={submit}
				class={isFull ? 'h-full' : 'flex flex-col gap-3 rounded-app bg-card p-5 shadow-card'}
			>
				<MomentFields
					bind:this={fields}
					bind:title={draft.title}
					bind:body={draft.body}
					bind:isFull
					{candidates}
					{tags}
					visibility={draft.visibility}
					sameDay={{ shown: joins, text: t('journal.joinsThatDay') }}
					error={uploadError ?? error}
					{saving}
					saveLabel={t('journal.saveEntry')}
					{isPrimary}
					{immichLibrary}
					onfiles={(files) => (draft.files = [...draft.files, ...files])}
					onimmich={() => (libraryOpen = true)}
					oncancel={cancel}
				>
					{#snippet day()}
						<DayPill name="entryDate" value={today} {today} bind:chosen={draft.day} />
					{/snippet}
					{#snippet photos()}
						<MomentPhotos bind:files={draft.files} bind:linking={draft.linking} />
					{/snippet}
					{#snippet audience()}
						<ShareSwitch
							name="visibility"
							shared={draft.visibility === 'shared'}
							onchange={(shared) => (draft.visibility = shared ? 'shared' : 'private')}
						/>
					{/snippet}
				</MomentFields>
			</form>
		</FocusDialog>
	</div>
{/if}

{#if immichLibrary}
	<ImmichLibraryPicker
		bind:open={libraryOpen}
		{day}
		onlink={(picked) => {
			draft.linking = withPicked(draft.linking, picked, { limit: SENT_IMMICH_LIMIT });
		}}
	/>
{/if}
