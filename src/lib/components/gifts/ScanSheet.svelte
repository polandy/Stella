<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { INPUT } from '#lib/components/ui/inputs.js';
	import Spinner from '#lib/components/ui/Spinner.svelte';
	import { readProductCode } from '#lib/gifts/product-code.js';
	import { ScanCamera } from '#lib/gifts/scan-camera.svelte.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { takeFiles } from '#lib/media/take-files.js';
	import { onDestroy, onMount, untrack } from 'svelte';
	import ScanCard from './ScanCard.svelte';

	// Codes by the camera or from a picture (docs/dev/02 §2.25.17); both boxes keep their height, so nothing jumps.
	interface Props {
		/** A card per code, the sheet staying open; else one code goes to `oncode`. */
		series: boolean;
		oncode: (code: string) => void;
		/** The member would rather type it into the form. */
		ontype: () => void;
		/** `added`: something was put into the stock, so the form is done with. */
		onclose: (added: boolean) => void;
		/** Where things already wait, offered on a card. */
		places: readonly string[];
		/** What must be done before the stock may be asked about or added to under `code`. */
		before: (code: string) => Promise<void>;
	}
	let { series, oncode, ontype, onclose, places, before }: Props = $props();

	const t = useTranslate();
	const uid = $props.id();
	let dialog: HTMLDialogElement;

	/** The code whose card is open. */
	let card = $state<string | null>(null);
	/** Kept for the next card. */
	let place = $state<string | null>(null);
	let added = $state(0);
	let last = $state('');
	let refusal = $state<string | null>(null);
	/** An add is on the device and not refused. */
	let held = false;
	let resultBox: HTMLDivElement;
	let typing = false;

	/** Closed by hand first: the browser then gives the focus back to the form. */
	function leaveWith(then: () => void) {
		dialog.close();
		then();
	}
	function take(code: string) {
		if (!series) return leaveWith(() => oncode(code));
		card = code;
		// The control that led here goes with the card's arrival; the keyboard stays at the card.
		resultBox.focus();
	}
	const camera = new ScanCamera(
		take,
		untrack(() => series)
	);
	onMount(camera.start);
	onDestroy(camera.stop);

	/** Its own derived, as setting the same stream again would restart the picture. */
	const stream = $derived(camera.view.stream);
	const problem = $derived.by(() => {
		const state = camera.view.camera;
		return state === 'starting' || state === 'looking' ? null : state;
	});

	let typed = $state('');
	let refused = $state<'shape' | 'checkDigit' | null>(null);
	function lookUp(event: SubmitEvent) {
		event.preventDefault();
		const reading = readProductCode(typed);
		if (reading.ok) {
			camera.hold();
			take(reading.code);
		} else refused = reading.reason === 'checkDigit' ? 'checkDigit' : 'shape';
	}

	function pick(field: HTMLInputElement) {
		const [file] = takeFiles(field);
		if (file) void camera.readPicture(file);
	}

	function cardDone(code: string, title: string) {
		added++;
		last = title;
		card = null;
		typed = '';
		refusal = null;
		held = false;
		camera.next(code);
		// As in `take`; an add answered after *Done* finds no sheet.
		resultBox?.focus();
	}
</script>

<svelte:document onvisibilitychange={camera.pageTurned} />

<dialog
	bind:this={dialog}
	{@attach (sheet) => sheet.showModal()}
	aria-labelledby="{uid}-title"
	onclose={() => onclose((added > 0 || held) && !typing)}
	onclick={(event) => event.target === event.currentTarget && dialog.close()}
	class="mx-auto mt-auto mb-0 h-[min(88vh,720px)] w-full max-w-lg rounded-t-app border border-border bg-card p-0 text-fg shadow-pop backdrop:bg-bg-sunken/70 backdrop:backdrop-blur-sm md:m-auto md:h-[min(88vh,700px)] md:rounded-app"
	data-testid="scan-sheet"
>
	<div class="flex h-full flex-col">
		<header class="flex items-start gap-1 px-4 pt-4">
			<h2 id="{uid}-title" class="min-w-0 flex-1 text-lg font-semibold">
				{t('gifts.stock.scan.title')}
			</h2>
			<Button
				variant="ghost"
				size="sm"
				type="button"
				icon="remove"
				label={t('common.close')}
				onclick={() => dialog.close()}
			/>
		</header>

		<div class="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 pt-2 pb-3">
			{#if problem}
				<div
					class="flex h-50 shrink-0 flex-col items-center justify-center gap-2.5 rounded-app bg-bg-sunken px-5 text-center"
					role="alert"
					data-testid="scan-problem"
				>
					<Icon name="cameraOff" size={20} />
					<p class="font-semibold">{t(`gifts.stock.scan.${problem}`)}</p>
					<p class="text-sm text-fg-muted">{t(`gifts.stock.scan.${problem}.hint`)}</p>
				</div>
			{:else}
				<div
					class="relative h-50 shrink-0 overflow-hidden rounded-app bg-scrim text-scrim-fg"
					data-testid="scan-camera"
				>
					<video
						{@attach (video) => {
							camera.video = video;
							video.srcObject = stream;
						}}
						autoplay
						muted
						playsinline
						class="size-full object-cover"
					></video>
					<div
						class="absolute top-1/2 left-1/2 h-[46%] w-[76%] -translate-1/2 rounded-app border-2 border-scrim-fg/90"
						aria-hidden="true"
					></div>
					<p class="absolute inset-x-0 bottom-2 px-2 text-center text-[0.8125rem]">
						<span class="rounded-control bg-scrim/60 px-1.5 py-0.5">
							{t('gifts.stock.scan.hold')}
						</span>
					</p>
				</div>
			{/if}

			<div
				bind:this={resultBox}
				tabindex="-1"
				class="flex h-63 shrink-0 flex-col gap-2 rounded-app border border-border-subtle p-3"
				data-testid="scan-result"
			>
				{#if card}
					{@const code = card}
					<ScanCard
						{code}
						{places}
						bind:place
						{before}
						onheld={(value) => (held = value)}
						ondone={(title) => cardDone(code, title)}
						onrefused={(reason) => (refusal = reason)}
					/>
				{:else if problem}
					<form class="contents" onsubmit={lookUp} novalidate>
						<div>
							<label
								for="{uid}-code"
								class="mb-1.5 block text-xs font-semibold tracking-wide text-fg-subtle uppercase"
							>
								{t('gifts.stock.scan.code')}
							</label>
							<input
								id="{uid}-code"
								inputmode="numeric"
								autocomplete="off"
								class={['block w-full', INPUT, refused && 'border-danger']}
								bind:value={typed}
								oninput={() => (refused = null)}
								aria-invalid={refused !== null}
								aria-describedby="{uid}-refused"
								data-testid="scan-code"
							/>
							<p
								id="{uid}-refused"
								class="mt-1.5 text-xs leading-4 text-danger"
								aria-live="polite"
								data-testid="scan-refused"
							>
								{#if refused}
									{refused === 'shape' ? t('errors.stock.badCodeShape') : t('errors.stock.badCode')}
								{/if}
							</p>
						</div>
						{@render pictureLine()}
						<Button
							variant="primary"
							type="submit"
							class="mt-auto w-full"
							data-testid="scan-look-up"
						>
							{t('gifts.stock.scan.lookUp')}
						</Button>
					</form>
				{:else}
					<p class="flex items-center gap-2 font-semibold">
						<Spinner />{t('gifts.stock.scan.looking')}
					</p>
					<p class="text-sm text-fg-muted">{t('gifts.stock.scan.keptHere')}</p>
					{@render pictureLine()}
					<Button
						variant="secondary"
						type="button"
						class="mt-auto w-full"
						onclick={() => {
							typing = true;
							leaveWith(ontype);
						}}
						data-testid="scan-type"
					>
						{t('gifts.stock.scan.typeIt')}
					</Button>
				{/if}
			</div>

			{#if refusal}
				<p class="text-sm text-danger" role="alert" data-testid="scan-refusal">{refusal}</p>
			{:else if added > 0}
				<p class="truncate text-sm text-fg-muted" role="status" data-testid="scan-recent">
					{t('gifts.stock.scan.recent', { count: added, title: last })}
				</p>
			{/if}
		</div>

		<footer class="flex items-center gap-2 border-t border-border-subtle px-4 py-3">
			<label
				class="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-control px-2 text-sm font-semibold text-primary hover:bg-bg-sunken has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus-ring has-disabled:cursor-default has-disabled:opacity-50 pointer-coarse:h-11"
			>
				<Icon name="photo" size={16} />{t('gifts.stock.scan.fromPicture')}
				<input
					type="file"
					accept="image/*"
					class="sr-only"
					disabled={camera.view.picture === 'reading' || card !== null}
					onchange={(event) => pick(event.currentTarget)}
					data-testid="scan-picture"
				/>
			</label>
			{#if series}
				<Button
					variant="secondary"
					type="button"
					class="ml-auto"
					onclick={() => dialog.close()}
					data-testid="scan-done"
				>
					{t('gifts.stock.scan.done')}
				</Button>
			{/if}
		</footer>
	</div>
</dialog>

{#snippet pictureLine()}
	<p class="text-sm text-fg" role="status" data-testid="scan-picture-line">
		{camera.view.picture === 'noCode' ? t('gifts.stock.scan.noCode') : ''}
	</p>
{/snippet}
