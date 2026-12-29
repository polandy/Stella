<script lang="ts" module>
	/** What a suggestion's row shows: the person, or the item. */
	export interface SuggestionRow {
		title: string;
		/** Beside the title: what the present would be for. */
		beside?: string | null;
		/** A person's id, for their avatar; a stock item has none. */
		personId?: string;
		photoId: string | null;
	}
</script>

<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import Spinner from '#lib/components/ui/Spinner.svelte';
	import {
		suggestNote,
		type StockSuggestion,
		type SuggestAbout
	} from '#lib/gifts/stock-suggest.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { thumbnailUrl } from '#lib/media/urls.js';
	import { StockSuggester } from './stock-suggest.svelte.js';

	// What the assistant suggests from the stock (docs/dev/02 §2.28.18): asked by a tap, never by itself; each suggestion only opens *Assign…*.
	interface Props {
		about: SuggestAbout;
		online: boolean;
		/** Says what is read and that nothing is saved. */
		hint?: string | null;
		/** Asks at once: the tap that opened the sheet was the question. */
		askNow?: boolean;
		/** Null for one the page no longer shows. */
		rowOf: (card: StockSuggestion) => SuggestionRow | null;
		onAssign: (card: StockSuggestion) => void;
	}
	let { about, online, hint = null, askNow = false, rowOf, onAssign }: Props = $props();

	const t = useI18n().t;
	const uid = $props.id();
	const suggester = new StockSuggester();
	onMount(() => {
		if (askNow) void suggester.ask(about);
	});
	onDestroy(() => suggester.close());

	const answer = $derived(suggester.state);
	const reading = $derived(answer.phase === 'reading');
	const rows = $derived(
		answer.phase === 'done'
			? answer.cards.flatMap((card) => {
					const row = rowOf(card);
					return row ? [{ card, row }] : [];
				})
			: []
	);
	const note = $derived(
		suggestNote(
			answer.phase === 'done' ? { ...answer, cards: rows.map(({ card }) => card) } : answer,
			suggester.elapsed
		)
	);

	/** The one button: asks, stops waiting, or asks again after a failure. */
	const label = $derived(
		reading
			? t('common.cancel')
			: !online
				? t('assistant.needsConnection')
				: answer.phase === 'failed'
					? t('assistant.retry')
					: t('gifts.stock.suggest.ask')
	);
	const act = () => (reading ? suggester.close() : void suggester.ask(about));

	/** Told once per change, not with every second that passes. */
	const announced = $derived(
		reading
			? t('gifts.stock.suggest.reading')
			: answer.phase !== 'done'
				? ''
				: rows.length === 0
					? t('gifts.stock.suggest.none')
					: t('gifts.stock.suggest.found', { count: rows.length })
	);

	let heading = $state<HTMLElement>();
	let action = $state<HTMLElement>();
	// The button goes once the answer is there; whoever stood on it goes on from the heading.
	$effect.pre(() => {
		if (answer.phase === 'done' && action?.contains(document.activeElement))
			void tick().then(() => heading?.focus());
	});
</script>

<section
	class="rounded-app border border-primary/30 bg-card p-3"
	aria-labelledby="{uid}-title"
	data-testid="stock-suggestions"
>
	<h3
		bind:this={heading}
		id="{uid}-title"
		tabindex="-1"
		class="flex items-center gap-1.5 text-sm font-semibold text-primary"
	>
		<Icon name="sparkle" size={15} />
		{answer.phase === 'done' ? t('gifts.stock.suggest.title') : t('gifts.stock.suggest.ask')}
	</h3>
	<p class="sr-only" role="status">{announced}</p>

	{#if answer.phase === 'done'}
		{#if rows.length > 0}
			<ul class="divide-y divide-border-subtle">
				{#each rows as { card, row } (`${card.contactId} ${card.stockItemId}`)}
					<li class="flex items-start gap-2.5 py-2.5" data-testid="stock-suggestion">
						{#if row.personId !== undefined}
							<Avatar id={row.personId} name={row.title} avatarPhotoId={row.photoId} size={32} />
						{:else if row.photoId}
							<img
								src={thumbnailUrl(row.photoId)}
								alt=""
								class="size-9 shrink-0 rounded-control object-cover"
							/>
						{:else}
							<span
								class="grid size-9 shrink-0 place-items-center rounded-control bg-bg text-fg-subtle"
								aria-hidden="true"
							>
								<Icon name="stored" size={16} />
							</span>
						{/if}
						<div class="min-w-0 flex-1">
							<p class="text-sm break-words">
								<span class="font-medium">{row.title}</span>
								{#if row.beside}
									<span class="text-xs text-fg-subtle">· {row.beside}</span>
								{/if}
							</p>
							<p class="mt-0.5 text-[0.8125rem] wrap-anywhere text-fg-muted">{card.reason}</p>
						</div>
						<Button size="sm" type="button" onclick={() => onAssign(card)}>
							{t('gifts.stock.assign.open')}
						</Button>
					</li>
				{/each}
			</ul>
		{/if}
		{#if note?.kind === 'none'}
			<p class="mt-1.5 text-sm text-fg-muted" aria-hidden="true" data-testid="stock-suggest-note">
				{t('gifts.stock.suggest.none')}
			</p>
		{:else if note?.kind === 'leftOut'}
			<p class="mt-1 text-xs text-fg-subtle" data-testid="stock-suggest-note">
				{t('gifts.stock.suggest.leftOut', { count: note.count })}
			</p>
		{/if}
	{:else}
		<!-- One height for asking, waiting and failing: neither the seconds nor a failure moves the page. -->
		<div class="mt-1 flex min-h-16 items-center gap-2">
			<div class="flex min-w-0 flex-1 items-center gap-2 text-[0.8125rem] leading-[1.45]">
				{#if note?.kind === 'failed'}
					<FormError
						message={note.message ?? t('assistant.error.unreachable')}
						variant="inline"
						size="xs"
						data-testid="stock-suggest-note"
					/>
				{:else if note?.kind === 'reading' || note?.kind === 'still'}
					<Spinner />
					<p class="tabular-nums" aria-hidden="true" data-testid="stock-suggest-note">
						{note.kind === 'still'
							? t('gifts.stock.suggest.still', { seconds: note.seconds })
							: t('gifts.stock.suggest.reading')}
					</p>
				{:else if hint}
					<p class="text-xs text-fg-subtle">{hint}</p>
				{/if}
			</div>
			<span bind:this={action} class="shrink-0">
				<Button
					variant={reading ? 'ghost' : 'secondary'}
					size="sm"
					type="button"
					disabled={!reading && !online}
					onclick={act}
					data-testid="stock-suggest-ask"
				>
					{label}
				</Button>
			</span>
		</div>
	{/if}
</section>
