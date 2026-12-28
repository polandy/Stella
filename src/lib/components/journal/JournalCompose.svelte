<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import { goto, preloadData } from '$app/navigation';
	import { issueCommand } from '#lib/commands/issue.svelte.js';
	import ImmichLibraryPicker from '#lib/components/immich/ImmichLibraryPicker.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import DayPill from '#lib/components/ui/DayPill.svelte';
	import FocusDialog from '#lib/components/ui/FocusDialog.svelte';
	import PrivateMark from '#lib/components/ui/PrivateMark.svelte';
	import ShareSwitch from '#lib/components/ui/ShareSwitch.svelte';
	import Veil from '#lib/components/ui/Veil.svelte';
	import { pickedDayLabel } from '#lib/dates/recent.js';
	import { enhance } from '#lib/forms/enhance.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { pickedTokens, SENT_IMMICH_LIMIT } from '#lib/immich/library-pick.js';
	import { processImage } from '#lib/media/process-image.js';
	import { asTyped } from '#lib/mentions/picks.js';
	import { reveal } from '#lib/motion/motion.svelte.js';
	import { placeholderFor } from '#lib/privacy/veil.js';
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
	import { deviceDrafts, unsavedDrafts } from '#lib/story/unsaved-drafts.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { onMount, tick, untrack, type ComponentProps } from 'svelte';
	import { ulid } from 'ulid';
	import { discardedDrafts, openJournal, type PutAway } from './discarded.js';
	import MomentFields from './MomentFields.svelte';
	import MomentPhotos from './MomentPhotos.svelte';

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

	const i18n = useI18n();
	const t = i18n.t;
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
	let submittedOn = '';
	let isLeft = false;
	let isRead = $state(false);
	/** The form was opened by a moment left unsaved, which had photos then. */
	let isBack = $state(false);
	let hadPhotos = $state(false);
	/** The outbox holds the save and would send it after a reload, so nothing else may bring it back. */
	let isQueued = $state(false);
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
		if (isRead && !isQueued) drafts.keep(journalId, draft, { today, hadPhotos });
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

	onMount(() => {
		const left = drafts.read(journalId, today);
		if (left) {
			({ draft, hadPhotos } = left);
			isBack = true;
			isHidden = draft.visibility === 'private' && veil.isVeiled(veilId);
			// Nobody asked for the form: the cursor, and a phone's keyboard, stay out of it.
			takesCursor = isHidden ? 'ifFree' : 'never';
			onReopen();
		}
		isRead = true;
		const leave = discardedDrafts.place(journalId, (left) => {
			if (saving) return false;
			draft = broughtBack(left.draft, draft);
			isBack ||= left.isBack;
			hadPhotos ||= left.hadPhotos;
			isHidden = (isHidden || left.isHidden) && veil.isVeiled(veilId);
			takesCursor = isHidden ? 'ifFree' : 'always';
			onReopen();
			void tick().then(() => fields?.focusText());
			return true;
		});
		return () => {
			isLeft = true;
			leave();
		};
	});

	/** The form still open keeps its text itself; one left by now gives it to the journal's next form, else to the device. */
	async function keepRefused() {
		if (!isLeft) return;
		const left = { draft, isBack: true, hadPhotos, isHidden: false };
		if (await discardedDrafts.give(journalId, left, async () => {})) return;
		const since = drafts.read(journalId, submittedOn);
		drafts.keep(journalId, broughtBack(draft, since?.draft ?? EMPTY_DRAFT), {
			today: submittedOn,
			hadPhotos: hadPhotos || (since?.hadPhotos ?? false)
		});
	}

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
					isQueued = true;
					drafts.forget(journalId);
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
				onRefused: keepRefused,
				onApplied: finish,
				onKept: finish
			},
			() => {}
		)
	);
	const submit: SubmitFunction = async (input) => {
		saving = true;
		submittedOn = today;
		uploadError = null;
		try {
			return await save(input);
		} finally {
			saving = isQueued = false;
		}
	};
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
			<div
				class="flex flex-col gap-3 rounded-app bg-card p-5 shadow-card"
				data-testid="draft-veiled"
			>
				{@render back()}
				<div class="flex items-center gap-2 text-sm text-fg-muted">
					<span>{pickedDayLabel(i18n, day, today)}</span>
					<PrivateMark tone="pill" />
				</div>
				<Veil id={veilId} isPrivate label={t('privacy.veil.moment')}>
					{#snippet standIn()}
						{#if draft.title}
							<p class="mb-2 font-medium text-fg">{placeholderFor(draft.title)}</p>
						{/if}
						<p class="whitespace-pre-line text-fg">
							{placeholderFor(asTyped(draft.body, candidates))}
						</p>
					{/snippet}
				</Veil>
			</div>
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
