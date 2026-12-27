<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import { MOMENT_KEY, type PreviewRow } from '#lib/assistant/preview.js';
	import {
		addedInstead,
		chosenAs,
		circleCreated,
		datedAs,
		edited,
		fieldKey,
		fieldRestored,
		momentToggled,
		newPeopleOf,
		notYetShown,
		occasionAs,
		settledAs,
		swapped,
		toggled,
		withoutGiver,
		type Review
	} from '#lib/assistant/review.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { ComposerCandidate } from '#lib/stream/composer-state.js';
	import type { SetResult } from '#lib/stream/composer-send.js';
	import ChangeResult from './ChangeResult.svelte';
	import ChangeRow from './ChangeRow.svelte';

	// The preview after *Continue* (docs/dev/02 §2.28.1): every change is a new review; nothing is written from here.

	interface Props {
		/** Null once saved or before anything was read. */
		review: Review | null;
		rows: readonly PreviewRow[];
		/** What the last change set saved. */
		result?: SetResult | null;
		/** A save is under way, so nothing may be taken back yet. */
		busy?: boolean;
		onundo?: () => void;
		/** *Write something else*, and back to the suggestion after an undo. */
		ondismiss?: () => void;
		onedit?: () => void;
		/** The field says something else than what was read. */
		stale: boolean;
		candidates: readonly ComposerCandidate[];
		onchange: (review: Review) => void;
		onresort: () => void;
		/** *Answer it as a question*: the reading took a question for a change; absent while Ask cannot be reached. */
		onask?: (() => void) | undefined;
	}
	let {
		review,
		rows,
		result = null,
		busy = false,
		onundo,
		ondismiss,
		onedit,
		stale,
		candidates,
		onchange,
		onresort,
		onask
	}: Props = $props();

	const t = useTranslate();
	const notYet = $derived(review ? notYetShown(review) : []);
	/** The names by id, with those of the people the set would add. */
	const names = $derived({
		...review?.sorted.names,
		...Object.fromEntries(
			(review ? newPeopleOf(review) : []).map((one) => [
				one.key,
				`${one.firstName} ${one.lastName}`.trim()
			])
		)
	});
	const unknown = $derived(
		(review?.sorted.unknown ?? []).filter(
			(line) => line.key === undefined || !review?.created.includes(line.key)
		)
	);
	const changes = $derived(rows.filter((row) => row.action !== 'moment'));
	const keeping = $derived(rows.filter((row) => row.risk !== 'removes'));
	const removing = $derived(rows.filter((row) => row.risk === 'removes'));
	// The same object through every change of the member's, a new one with each reading.
	const reading = $derived(review?.sorted);
	const nothing = $derived(changes.length === 0 && notYet.length === 0 && unknown.length === 0);
</script>

{#snippet list(review: Review, shown: readonly PreviewRow[])}
	<ul class="mt-2 flex flex-col gap-2">
		{#each shown as row (row.key)}
			<ChangeRow
				{row}
				{names}
				context={review.sorted.context}
				{candidates}
				disabled={stale}
				ontoggle={() =>
					onchange(
						row.key === MOMENT_KEY ? momentToggled(review, row.ticked) : toggled(review, row.key)
					)}
				onopen={(what, field) => {
					const earlier = review;
					return () => onchange(fieldRestored(review, earlier, field.key ?? row.key, what));
				}}
				ontext={(text, field) =>
					onchange(
						edited(
							review,
							field.key ?? row.key,
							text,
							field.edit?.type === 'text' && field.edit.lines
						)
					)}
				onchoice={(value, field) => onchange(chosenAs(review, field.key ?? row.key, value))}
				onday={(day) => onchange(datedAs(review, row.key, day))}
				onoccasion={(occasion) => onchange(occasionAs(review, row.key, occasion))}
				onperson={(key, id) => onchange(settledAs(review, key, id))}
				onnone={(key) => onchange(withoutGiver(review, key))}
				oninstead={(key) => onchange(addedInstead(review, key))}
				onswap={(id) => onchange(swapped(review, fieldKey(row.key, 'stays'), id))}
				onreveal={(value) => onchange(chosenAs(review, fieldKey(row.key, 'reveal'), value))}
			/>
			{#if row.changed || row.refused}
				<li class="rounded-app bg-warning-soft px-2 py-1.5 text-sm text-fg" role="alert">
					{row.refused ?? t('assistant.changedMeanwhile')}
				</li>
			{/if}
		{/each}
	</ul>
{/snippet}

{#if result && onundo && ondismiss && onedit}
	<ChangeResult {result} {busy} {onundo} {ondismiss} {onedit} />
{/if}
{#if review}
	<section
		class="mx-3 mb-2 rounded-app bg-bg p-3"
		aria-label={t('assistant.head')}
		aria-live="polite"
		data-testid="composer-proposals"
	>
		<h2 class="text-sm font-bold text-fg">
			{t(nothing ? 'assistant.nothing' : 'assistant.head')}
		</h2>
		{#if !nothing}
			<p class="text-xs text-fg-muted">{t('assistant.headSub')}</p>
		{/if}

		{#if onask}
			<button
				type="button"
				onclick={onask}
				class="mt-1 text-sm font-semibold text-link hover:underline"
				data-testid="answer-as-question"
			>
				{t('assistant.askInstead')}
			</button>
		{/if}

		{#if stale}
			<p
				class="mt-2 flex flex-wrap items-center gap-2 rounded-app bg-warning-soft px-2 py-1 text-sm text-fg"
				role="status"
			>
				{t('assistant.stale')} ·
				<button type="button" onclick={onresort} class="font-semibold text-link hover:underline">
					{t('assistant.sortAgain')}
				</button>
			</p>
		{/if}

		<!-- A new reading starts with every editor and question closed. -->
		{#key reading}
			{@render list(review, keeping)}
		{/key}

		{#if review.sorted.unread > 0}
			<p class="mt-2 flex gap-2 rounded-app bg-warning-soft px-2 py-1.5 text-sm text-fg">
				<Icon name="conflict" size={14} class="mt-1 shrink-0" />
				{t('assistant.unread', { count: review.sorted.unread })}
			</p>
		{/if}
		{#each notYet as line, index (index)}
			{@const what = t(`assistant.notYet.${line.action}`, line)}
			<p class="mt-2 text-sm break-words text-fg-muted" data-testid="proposal-not-yet">
				{t('assistant.notYet')}
				{#if line.personId}
					<a href="/contacts/{line.personId}" class="text-link hover:underline">{what}</a>
				{:else}
					{what}
				{/if}
			</p>
		{/each}

		{#each unknown as line, index (index)}
			{@const what = t(`assistant.unknown.${line.kind}`, line)}
			{@const joinKey = line.key}
			<p class="mt-2 text-sm break-words text-fg-muted" data-testid="proposal-unknown">
				{#if line.personId}
					<a href="/contacts/{line.personId}" class="text-link hover:underline">{what}</a>
				{:else}
					{what}
				{/if}
				{#if joinKey !== undefined && !stale}
					·
					<button
						type="button"
						onclick={() => review && onchange(circleCreated(review, joinKey))}
						class="font-semibold text-link hover:underline"
						data-testid="create-circle"
					>
						{t('assistant.createCircle')}
					</button>
				{/if}
			</p>
		{/each}

		{#if removing.length > 0}
			<div class="mt-4 border-t border-border pt-3">
				<h2 class="text-sm font-bold text-danger">{t('assistant.removing')}</h2>
				<p class="text-xs text-fg-muted">{t('assistant.removingSub')}</p>
				{#key reading}
					{@render list(review, removing)}
				{/key}
			</div>
		{/if}
	</section>
{/if}
