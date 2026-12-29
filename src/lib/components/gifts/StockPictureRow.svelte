<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import { shownPicture } from '#lib/gifts/code-form.js';
	import { pickTurns } from '#lib/gifts/stock-picture-pick.js';
	import type { StockPicture } from '#lib/gifts/stock-picture.svelte.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { processStockPicture } from '#lib/media/process-image.js';
	import { takeFiles } from '#lib/media/take-files.js';
	import { thumbnailUrl } from '#lib/media/urls.js';
	import { ulid } from 'ulid';
	import { onDestroy } from 'svelte';

	// The picture row of the stock form (docs/dev/02 §2.25.17): a 72 px slot and two buttons that never change, so nothing moves.
	interface Props {
		picture: StockPicture;
		/** The picture of the stored item one more is counted on; it cannot be changed here. */
		storedPhotoId: string | null;
	}
	let { picture, storedPhotoId }: Props = $props();

	const t = useTranslate();
	let failed = $state(false);
	let preview = $state<string | null>(null);
	const turns = pickTurns();
	onDestroy(turns.close);

	$effect(() => {
		if (!picture.picked) return;
		const url = URL.createObjectURL(picture.picked.photo.thumb);
		preview = url;
		return () => {
			URL.revokeObjectURL(url);
			preview = null;
		};
	});

	const kind = $derived(shownPicture(picture.slot));
	const leftOut = $derived(kind === 'none' && picture.slot.dropped);
	const shown = $derived(
		kind === 'suggestion'
			? picture.slot.suggestion
			: kind === 'none'
				? null
				: picture.picked
					? preview
					: picture.storedId
						? thumbnailUrl(picture.storedId)
						: null
	);

	async function pick(field: HTMLInputElement) {
		const [file] = takeFiles(field);
		const lands = file ? turns.next() : null;
		if (!file || !lands) return;
		picture.busy = true;
		failed = false;
		try {
			const processed = await processStockPicture(file);
			if (!lands()) return;
			picture.take({ photo: { id: ulid(), ...processed }, parentId: ulid() });
		} catch (error) {
			console.error('Could not read the picture:', error);
			if (lands()) failed = true;
		}
		if (lands()) picture.busy = false;
	}

	const PICK =
		'h-9 cursor-pointer items-center gap-1.5 rounded-control border border-border bg-card px-3 text-[0.8125rem] font-semibold whitespace-nowrap text-fg shadow-card hover:bg-card-hover has-disabled:cursor-default has-disabled:opacity-50 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus-ring pointer-coarse:h-11';
</script>

{#snippet field(camera: boolean)}
	<input
		type="file"
		accept="image/*"
		capture={camera ? 'environment' : undefined}
		class="sr-only"
		disabled={storedPhotoId !== null}
		onchange={(event) => pick(event.currentTarget)}
		data-testid={camera ? 'stock-picture-camera' : 'stock-picture-file'}
	/>
{/snippet}

{#if picture.change.kind === 'set'}
	<input type="hidden" name="pictureForId" value={picture.change.parentId} />
{:else if picture.change.kind === 'remove'}
	<input type="hidden" name="removePicture" value="yes" />
{/if}
<div>
	<span class="mb-1.5 block text-xs font-semibold tracking-wide text-fg-subtle uppercase">
		{t('gifts.stock.picture.label')}
	</span>
	<div class="flex h-18 items-center gap-3" data-testid="stock-picture-row">
		{#if storedPhotoId !== null}
			<img
				src={thumbnailUrl(storedPhotoId)}
				alt=""
				class="size-18 shrink-0 rounded-control object-cover"
				data-testid="stock-picture-stored"
			/>
		{:else if shown}
			<button
				type="button"
				class="relative size-18 shrink-0 cursor-pointer rounded-control"
				aria-label={kind === 'suggestion'
					? t('gifts.stock.code.dropPicture')
					: t('gifts.stock.picture.remove')}
				onclick={() => picture.tap()}
				data-testid="stock-picture-remove"
			>
				<img src={shown} alt="" class="size-18 rounded-control object-cover" />
				<span
					class="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-card text-fg shadow-card"
				>
					<Icon name="remove" size={14} />
				</span>
			</button>
		{:else if leftOut}
			<button
				type="button"
				class="grid size-18 shrink-0 cursor-pointer place-items-center rounded-control border border-dashed border-border bg-bg text-fg-muted"
				aria-label={t('gifts.stock.code.useSuggestion')}
				onclick={() => picture.tap()}
				data-testid="stock-picture-restore"
			>
				<Icon name="restore" size={22} />
			</button>
		{:else}
			<span
				class="grid size-18 shrink-0 place-items-center rounded-control border border-dashed border-border bg-bg text-fg-subtle"
				aria-hidden="true"
				data-testid="stock-picture-empty"
			>
				<Icon name="photo" size={22} />
			</span>
		{/if}
		<div class="flex min-w-0 flex-1 flex-col gap-1">
			<p
				class={['text-xs leading-4', failed ? 'text-danger' : 'text-fg-muted']}
				role={failed ? 'alert' : undefined}
				data-testid="stock-picture-line"
			>
				{failed
					? t('errors.stock.badPicture')
					: storedPhotoId !== null
						? t('gifts.stock.picture.hint')
						: picture.slot.own && picture.picked
							? t('gifts.stock.picture.own')
							: kind === 'suggestion'
								? t('gifts.stock.code.suggested')
								: leftOut
									? t('gifts.stock.code.leftOut')
									: t('gifts.stock.picture.hint')}
			</p>
			<div class="flex gap-2">
				<label class="{PICK} hidden pointer-coarse:inline-flex">
					<Icon name="camera" size={14} />{t('gifts.stock.picture.photo')}
					{@render field(true)}
				</label>
				<label class="{PICK} inline-flex">
					<Icon name="photo" size={14} />{t('gifts.stock.picture.choose')}
					{@render field(false)}
				</label>
			</div>
		</div>
	</div>
</div>
