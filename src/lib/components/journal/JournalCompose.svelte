<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import { goto, preloadData } from '$app/navigation';
	import { issueCommand } from '#lib/commands/issue.svelte.js';
	import ImmichLibraryPicker from '#lib/components/immich/ImmichLibraryPicker.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import DayPill from '#lib/components/ui/DayPill.svelte';
	import FocusDialog from '#lib/components/ui/FocusDialog.svelte';
	import ShareSwitch from '#lib/components/ui/ShareSwitch.svelte';
	import { enhance } from '#lib/forms/enhance.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { pickedTokens, SENT_IMMICH_LIMIT } from '#lib/immich/library-pick.js';
	import { processImage } from '#lib/media/process-image.js';
	import { reveal } from '#lib/motion/motion.svelte.js';
	import { useVeil } from '#lib/privacy/veil.svelte.js';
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
	import { whenSaveIsOver, whileSaving } from '#lib/story/save-locks.js';
	import { deviceDrafts, unsavedDrafts, type UnsavedDraft } from '#lib/story/unsaved-drafts.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { onMount, tick, untrack, type ComponentProps } from 'svelte';
	import { ulid } from 'ulid';
	import { discardedDrafts, keepRefused, openJournal, type PutAway } from './discarded.js';
	import MomentFields from './MomentFields.svelte';
	import MomentPhotos from './MomentPhotos.svelte';
	import VeiledDraft from './VeiledDraft.svelte';

	// A new moment on the journal page (docs/dev/02 §2.20); mounted for the page's whole visit and shown while `open`; what is typed stays on the device until it is saved or cancelled.
	let {
		open,
		memberId,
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
		/** Whose unsaved moments these are; nobody else on the device is shown them. */
		memberId: string;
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
		/** *Undo* or a reload brought a moment back; the page shows the form. */
		onReopen: () => void;
		/** The moment was saved, kept or cancelled; the page closes the form. */
		onClose: () => void;
	} = $props();

	const t = useI18n().t;
	const removals = useRemovals();
	const veil = useVeil();

	let draft = $state<JournalDraft>({ ...EMPTY_DRAFT });
	let saving = $state(false);
	let uploadError = $state<string | null>(null);
	let fields: ReturnType<typeof MomentFields> | undefined = $state();
	let focus: ReturnType<typeof FocusDialog> | undefined = $state();
	let isFull = $state(false);

	// svelte-ignore state_referenced_locally -- the page is mounted anew for each person
	const drafts = unsavedDrafts(deviceDrafts, memberId);
	// svelte-ignore state_referenced_locally -- as above; a save may end after the page is left, when props are another page's
	const journalId = contact.id;
	let isLeft = false;
	let isRead = $state(false);
	/** The form was opened by a moment left unsaved, which had photos then. */
	let isBack = $state(false);
	let hadPhotos = $state(false);
	/** Takes the draft of the save on its way off the device; the outbox holds the save once `isTaken`. */
	let endSave = () => {};
	let isTaken = false;
	/** A private one stays veiled until asked for, like the moments below it (docs/dev/02 §2.10.1). */
	let isHidden = $state(false);
	const veilId = `draft:${journalId}`;
	const isVeiled = $derived(isHidden && veil.isVeiled(veilId));
	/** Whether the text takes the cursor as the form opens; `ifFree`: only from a veil that is gone. */
	let takesCursor: 'always' | 'ifFree' | 'never' = 'always';

	const day = $derived(draft.day ?? today);
	const joins = $derived(joinedMoment(ownMoments, { day, visibility: draft.visibility }) !== null);
	// Immich picks travel as references with signed tokens in the command (ADR-132).
	const immichTokens = $derived(pickedTokens([], draft.linking));
	let libraryOpen = $state(false);

	// The button that opened the form is out of sight, so the cursor goes to the text.
	$effect(() => {
		if (!open || !fields) return;
		const takes = takesCursor;
		takesCursor = 'always';
		if (takes === 'never') return;
		if (takes === 'ifFree' && document.activeElement !== document.body) return;
		// Once, as it opens: the call reads the text, and following that would move the cursor at each key.
		untrack(fields.focusText);
	});

	$effect(() => {
		// Shown once, it stays, whatever locks the page; only a hidden one taken back into it veils it again.
		if (open && isHidden && !isVeiled) isHidden = false;
	});

	$effect(() => {
		if (isRead && !saving) drafts.keep(journalId, draft, { today, hadPhotos });
	});

	function finish() {
		focus?.leaveNow();
		draft = { ...EMPTY_DRAFT };
		isBack = hadPhotos = isHidden = false;
		uploadError = null;
		onClose();
	}

	function cancel() {
		const left = { draft, isBack, hadPhotos, isHidden };
		finish();
		if (isWorthUndo(left.draft)) offer(left);
	}

	function offer(left: PutAway) {
		removals.notify(t('composer.discarded'), () => void bringBack(left));
	}

	async function bringBack(left: PutAway) {
		const { id } = contact;
		const way = { flush: () => removals.flush(), preloadData, goto };
		const isTaken = await discardedDrafts
			.give(id, left, () => openJournal(way, id))
			.catch(() => false);
		// The page could not be opened, or a save is on its way: the text stays on offer.
		if (!isTaken) offer(left);
	}

	/** Puts `left` back into the form, above what stands there; the cursor follows only where somebody `asked`. */
	function takeBack(left: PutAway, asked = true) {
		draft = broughtBack(left.draft, draft);
		isBack ||= left.isBack;
		hadPhotos ||= left.hadPhotos;
		isHidden = (isHidden || left.isHidden) && veil.isVeiled(veilId);
		if (asked || !open) takesCursor = isHidden ? 'ifFree' : asked ? 'always' : 'never';
		onReopen();
		if (asked) void tick().then(() => fields?.focusText());
	}

	const bringUp = (left: UnsavedDraft) =>
		takeBack({ ...left, isBack: true, isHidden: left.draft.visibility === 'private' }, false);

	function takeCutOff(name: string) {
		const left = drafts.takeSave(name, today);
		if (left && saving)
			drafts.setAside(journalId, left.draft, { today, hadPhotos: left.hadPhotos });
		else if (left) bringUp(left);
	}

	onMount(() => {
		const left = drafts.read(journalId, today);
		if (left) bringUp(left);
		isRead = true;
		const leaving = new AbortController();
		for (const name of drafts.saves(journalId))
			void whenSaveIsOver(navigator.locks, name, leaving.signal, () => takeCutOff(name));
		const leave = discardedDrafts.place(journalId, (left) => {
			if (saving) return false;
			takeBack(left);
			return true;
		});
		return () => {
			isLeft = true;
			leaving.abort();
			leave();
		};
	});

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
				onQueued: () => {
					isTaken = true;
					endSave();
				},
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
				onRefused: () => void (isTaken = false),
				onApplied: finish,
				onKept: finish
			},
			() => {}
		)
	);
	const submit: SubmitFunction = (input) => {
		const pressed = { draft, today, hadPhotos };
		saving = true;
		isTaken = false;
		uploadError = null;
		const id = ulid();
		// Asked for before the draft is there to be found, so no other tab gets the lock first.
		const done = whileSaving(navigator.locks, drafts.saveName(journalId, id), () =>
			send(input, pressed)
		);
		endSave = drafts.startSave(journalId, id, draft, pressed);
		return done;
	};
	async function send(
		input: Parameters<SubmitFunction>[0],
		pressed: { draft: JournalDraft; today: string; hadPhotos: boolean }
	) {
		try {
			return await save(input);
		} finally {
			// The form still open keeps its text itself.
			if (isLeft && !isTaken) await keepRefused(drafts, journalId, pressed);
			endSave();
			saving = false;
			// A save refused while this one was on its way waited for the form to be free.
			const aside = isLeft ? null : drafts.takeSetAside(journalId, today);
			if (aside) takeBack({ ...aside, isBack: true, isHidden: false });
		}
	}
</script>

{#snippet back()}
	<div class="flex items-center justify-between gap-3" data-testid="draft-back">
		<p class="text-sm text-fg-muted" role="status">
			{hadPhotos ? t('journal.draft.backWithoutPhotos') : t('journal.draft.back')}
		</p>
		<Button variant="ghost" size="sm" type="button" disabled={saving} onclick={cancel}>
			{t('journal.draft.discard')}
		</Button>
	</div>
{/snippet}

{#if open}
	<div transition:reveal>
		{#if isVeiled}
			<VeiledDraft {veilId} {draft} {day} {today} {candidates} line={back} />
		{:else}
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
					{#if isBack && !isFull}{@render back()}{/if}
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
		{/if}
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
