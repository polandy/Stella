<script lang="ts">
	import { issueCommand } from '#lib/commands/issue.svelte.js';
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import KeptItem from '#lib/components/pwa/KeptItem.svelte';
	import FromImmich from '#lib/components/immich/FromImmich.svelte';
	import type { ImmichCopy } from '#lib/media/copy-immich-photo.js';
	import MenuButton from '#lib/components/ui/MenuButton.svelte';
	import Section from '#lib/components/ui/Section.svelte';
	import { invalidateAll } from '$app/navigation';
	import type { JsonCommand } from '#lib/commands/commands.js';
	import { cardShape } from '#lib/people/empty-cards.js';
	import { sectionAnchor } from '#lib/people/sections.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { processImage } from '#lib/media/process-image.js';
	import { isKept, type KeptOf, type KeptPhoto } from '#lib/pwa/outbox.js';
	import { outbox } from '#lib/pwa/outbox.svelte.js';
	import { reachability } from '#lib/pwa/reachability.svelte.js';
	import { asksForMatchHint, matchHintName, shownMatchHint } from '#lib/immich/match-hint.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { deferredRemoval } from '#lib/undo/deferred-removal.js';
	import { removalKey } from '#lib/undo/keys.js';
	import { ulid } from 'ulid';
	import GroupPhotos from './GroupPhotos.svelte';
	import ImmichFacePicker from './ImmichFacePicker.svelte';
	import ImmichLine from './ImmichLine.svelte';
	import { ImmichMatchHint as MatchHint } from './immich-match-hint.svelte';
	import ImmichMatchHint from './ImmichMatchHint.svelte';
	import { INPUT } from '../ui/inputs';
	import PhotoCardBody from './PhotoCardBody.svelte';
	import { PhotoCardState, type PhotoView } from './photo-card-state.svelte';
	import PhotoTabs from './PhotoTabs.svelte';
	import type { PersonForm, PersonPageData } from './types';

	let {
		data,
		form,
		view = $bindable({ tab: 'all', expanded: false, askedByRow: null, shown: null })
	}: {
		data: PersonPageData;
		form: PersonForm;
		/** Tab, opened *All* and Immich pair (docs/dev/02 §2.24.8) are the page's, so a row's *Together* can switch them. */
		view?: PhotoView;
	} = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const c = $derived(data.contact);
	const removals = useRemovals();
	const card = new PhotoCardState(() => ({
		data,
		view,
		online: reachability.reachable,
		held: (photoId) => removals.isPending(removalKey('photo', photoId))
	}));
	const PANEL = 'photo-panel';

	// Photos are downscaled and EXIF-stripped in the browser, so no location leaves the device (docs/dev/02 §2.14).
	let picked = $state<File[]>([]);
	/** Copied from Immich (docs/dev/02 §2.24.9), each with the token that dates it on the server. */
	let fromImmich = $state<ImmichCopy[]>([]);
	let uploading = $state(false);
	let uploadError = $state<string | null>(null);

	// Uploads go through the outbox as `gallery.add` (docs/dev/04 ADR-076), kept on the device and shown above the grid until sent.
	const keptGallery = $derived(
		outbox.mine.filter(
			(item): item is KeptOf<'gallery.add'> =>
				isKept(item, 'gallery.add') && item.command.payload.contactId === c.id
		)
	);
	async function uploadPhotos(event: SubmitEvent) {
		event.preventDefault();
		const formEl = event.currentTarget as HTMLFormElement;
		if (picked.length + fromImmich.length === 0) return;
		uploading = true;
		uploadError = null;
		try {
			const photos: KeptPhoto[] = [];
			for (const file of picked) photos.push({ id: ulid(), ...(await processImage(file)) });
			for (const { file, immichToken } of fromImmich) {
				photos.push({ id: ulid(), ...(await processImage(file)), immichToken });
			}
			const visibility =
				new FormData(formEl).get('visibility') === 'private' ? 'private' : 'shared';
			const command: JsonCommand = issueCommand({
				id: ulid(),
				type: 'gallery.add',
				payload: { contactId: c.id, visibility }
			});
			if (!reachability.reachable) {
				await outbox.add(command, photos, c.displayName);
			} else {
				const delivery = await outbox.submit(command, photos, c.displayName);
				if (delivery.status === 'refused') {
					uploadError = delivery.reason;
					return;
				}
				if (delivery.status === 'applied') await invalidateAll();
			}
			picked = [];
			fromImmich = [];
			formEl.reset();
		} catch {
			uploadError = t('contact.photos.uploadFailed');
		} finally {
			uploading = false;
		}
	}

	// Immich (docs/dev/02 §2.24.2, §2.24.3): the card's menu, the linked person's photos and line; none without Immich or offline.
	let pickerOpen = $state(false);
	const showImmich = $derived(card.showImmich);
	/** The search the picker starts with: the name, without a nickname Immich would not know. */
	const immichSearchName = $derived(
		[c.firstName, c.lastName].filter(Boolean).join(' ') || c.displayName
	);

	// The suggestion for an unlinked person (docs/dev/02 §2.24.7), asked after load, at the card's foot; *Ignore* is held for the undo window (docs/dev/02 §2.23).
	const hintSituation = $derived({
		immichOn: data.immich !== null,
		online: reachability.reachable,
		linked: data.immich?.linked === true
	});
	const hint = new MatchHint(() => ({ contactId: c.id, asks: asksForMatchHint(hintSituation) }));
	const hintIgnoreKey = $derived(removalKey('immich-ignore', c.id));
	const hintFace = $derived(
		shownMatchHint({
			...hintSituation,
			answer: hint.answer,
			ignored:
				removals.isPending(hintIgnoreKey) ||
				(hint.answer !== null && hint.ignoredPair === `${c.id}/${hint.answer.personId}`)
		})
	);
	function ignoreHint(event: SubmitEvent) {
		event.preventDefault();
		const formEl = event.currentTarget as HTMLFormElement;
		const pair = `${c.id}/${new FormData(formEl).get('immichPersonId')}`;
		const removal = deferredRemoval(
			{
				kind: 'immich-ignore',
				id: c.id,
				label: t('immich.match.ignoredToast'),
				// Absolute: the window may close after the reader has moved on to another page.
				action: `/contacts/${encodeURIComponent(c.id)}?/ignoreImmichMatch`,
				body: new FormData(formEl)
			},
			{ address: location.href, fetch, reload: invalidateAll }
		);
		removals.remove({
			...removal,
			// The key is let go as the window closes, before the post; the row comes back only if the post fails.
			commit: async () => {
				hint.ignoredPair = pair;
				try {
					await removal.commit();
				} catch (error) {
					hint.ignoredPair = null;
					throw error;
				}
			}
		});
	}

	// Nothing to show: the card is one line (docs/dev/05 §5.5); the late suggestion hangs under it (`footer`) so the header does not move.
	const holdsSomething = $derived(
		card.gallery.length > 0 ||
			keptGallery.length > 0 ||
			data.groupPhotos.length > 0 ||
			(showImmich && (data.immich?.linked === true || Boolean(form?.immichError)))
	);
	/** The tabs, once there is a grid for them to choose: a gallery photo, or a linked person. */
	const hasGrid = $derived(card.gallery.length > 0 || card.linked);
</script>

<Section
	id={sectionAnchor('photos')}
	title={t('contact.section.photos')}
	addLabel={t('contact.photos.add')}
	empty={cardShape('photos', holdsSomething) === 'line' ? t('contact.photos.none') : undefined}
	error={form?.photoError ?? uploadError}
>
	{#snippet action()}
		{#if holdsSomething && hasGrid}
			<PhotoTabs
				tabs={card.tabs}
				chosen={card.tab}
				stellaCount={card.gallery.length}
				immichCount={card.immichCount}
				panel={PANEL}
				onchoose={(tab) => (view = { ...view, tab })}
			/>
		{/if}
	{/snippet}
	{#snippet menu()}
		{#if showImmich && data.immich}
			<MenuButton label={t('immich.menu.label')} align="end">
				{#snippet trigger()}{t('immich.menu.trigger')}{/snippet}
				{#snippet children({ close })}
					{#if data.immich?.linked}
						<form method="POST" action="?/unlinkImmich" class="contents">
							<button
								type="submit"
								role="menuitem"
								class="flex items-center gap-2 rounded-control px-2.5 py-1.5 text-left text-sm text-fg hover:bg-primary-soft focus-visible:bg-primary-soft"
							>
								<Icon name="unlink" size={14} />{t('immich.menu.unlink')}
							</button>
						</form>
					{:else}
						<button
							type="button"
							role="menuitem"
							onclick={() => {
								close();
								pickerOpen = true;
							}}
							class="flex items-center gap-2 rounded-control px-2.5 py-1.5 text-left text-sm text-fg hover:bg-primary-soft focus-visible:bg-primary-soft"
						>
							<Icon name="search" size={14} />{t('immich.menu.find')}
						</button>
					{/if}
				{/snippet}
			</MenuButton>
		{/if}
	{/snippet}
	{#if keptGallery.length > 0}
		<ul class="mb-3 flex flex-col gap-2" data-testid="kept-gallery">
			{#each keptGallery as item (item.command.id)}
				<li><KeptItem {item} /></li>
			{/each}
		</ul>
	{/if}
	{#if hasGrid}
		<PhotoCardBody {data} {card} bind:view panel={PANEL} />
	{/if}
	{#if data.groupPhotos.length > 0}
		<GroupPhotos photos={data.groupPhotos} />
	{/if}
	{#if showImmich}
		<ImmichLine person={data.immichPerson} error={form?.immichError ?? null} />
	{/if}

	{#snippet footer()}
		{#if hintFace}
			<ImmichMatchHint
				face={hintFace}
				askName={matchHintName(c)}
				contactName={c.displayName}
				onchoose={() => (pickerOpen = true)}
				onignore={ignoreHint}
			/>
		{/if}
	{/snippet}

	{#snippet editor()}
		<form onsubmit={uploadPhotos} class="flex flex-wrap items-end gap-3">
			<label class="flex flex-1 flex-col gap-1 text-sm">
				<span class="text-fg-muted">{t('contact.photos.pictures')}</span>
				<input
					name="files"
					type="file"
					accept="image/*"
					multiple
					required={fromImmich.length === 0}
					onchange={(e) => (picked = Array.from(e.currentTarget.files ?? []))}
					class={INPUT}
				/>
			</label>
			{#if data.immichLibrary}
				<FromImmich
					count={fromImmich.length}
					onadd={(copies) => (fromImmich = [...fromImmich, ...copies])}
				/>
			{/if}
			<fieldset class="flex items-center gap-3 text-sm">
				<legend class="sr-only">{t('common.visibility')}</legend>
				<label class="flex items-center gap-1.5">
					<input type="radio" name="visibility" value="shared" checked />
					{t('common.shared')}
				</label>
				<label class="flex items-center gap-1.5">
					<input type="radio" name="visibility" value="private" />
					{t('common.private')}
				</label>
			</fieldset>
			<Button variant="primary" size="sm" disabled={uploading}>
				{uploading ? t('contact.photos.adding') : t('common.add')}
			</Button>
		</form>
	{/snippet}
</Section>

{#if showImmich}
	<ImmichFacePicker
		contactId={c.id}
		name={c.displayName}
		searchName={immichSearchName}
		hasPhoto={c.avatarPhotoId !== null}
		bind:open={pickerOpen}
	/>
{/if}
