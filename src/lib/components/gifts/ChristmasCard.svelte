<script lang="ts">
	import ChristmasPersonRow from './ChristmasPersonRow.svelte';
	import type { GiftState } from '#lib/gifts/gifts.js';
	import { entryBeforePutOn, undoListAction, type ListState } from '#lib/gifts/christmas-list.js';
	import { enhance } from '#lib/forms/enhance.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import Button from '#lib/components/ui/Button.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import PersonSearchSelect from '#lib/components/people/PersonSearchSelect.svelte';
	import { reachability } from '#lib/pwa/reachability.svelte.js';
	import type { SelectablePerson } from '#lib/people/select.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { invalidateAll } from '$app/navigation';
	import { tick } from 'svelte';
	import { postListAction, refusalOf } from '#lib/gifts/christmas-list-post.svelte.js';

	// The household's working list of who gets what for Christmas (docs/dev/02 §2.25.18).
	interface Row {
		contactId: string;
		name: string;
		firstName: string;
		avatarPhotoId: string | null;
		state: ListState;
		gifts: {
			id: string;
			title: string;
			state: GiftState;
			hiddenFromRecipient: boolean;
			ours: boolean;
		}[];
		readyTitles: string[];
		lastYear: string | null;
		byHand: boolean;
	}
	interface Props {
		/** The writer's today: the day *Given* records. */
		today: string;
		/** Everybody the viewer may see; the picker offers those not on the list. */
		people: SelectablePerson[];
		/** What a post without script was refused with. */
		formError?: string | null;
		christmas: {
			eve: string;
			daysUntil: number;
			people: Row[];
			offIds: string[];
			counts: { ready: number; toBuy: number; nothing: number };
		};
	}
	let { christmas, today, people, formError = null }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;

	const removals = useRemovals();
	const offline = $derived(!reachability.reachable);
	let picking = $state(false);
	let pickedIds = $state<string[]>([]);
	let error = $state<string | null>(null);
	let pickForm = $state<HTMLFormElement>();
	const pickId = $props.id();
	const pool = $derived(
		people.filter((p) => !christmas.people.some((row) => row.contactId === p.id))
	);

	async function openPicker() {
		picking = true;
		await tick();
		document.getElementById(pickId)?.focus();
	}

	const day = $derived(
		new Date(christmas.eve).toLocaleDateString(i18n.intlLocale, {
			weekday: 'short',
			day: 'numeric',
			month: 'short',
			timeZone: 'UTC'
		})
	);
	const distance = $derived(
		christmas.daysUntil === 0
			? t('when.chip.today')
			: christmas.daysUntil === 1
				? t('when.chip.tomorrow')
				: t('dates.inDays', { days: christmas.daysUntil })
	);
	const segments = $derived(
		[
			{ key: 'ready', n: christmas.counts.ready, tone: 'bg-success' },
			{ key: 'toBuy', n: christmas.counts.toBuy, tone: 'bg-warning' },
			{ key: 'nothing', n: christmas.counts.nothing, tone: 'bg-danger' }
		].filter((segment) => segment.n > 0)
	);
	const chip: Record<ListState, string> = {
		nothing: 'bg-danger-soft text-fg',
		toBuy: 'bg-warning-soft text-fg',
		ready: 'bg-success/15 text-success-text'
	};

	function line(row: Row): string {
		if (row.state === 'ready') {
			return t('gifts.christmas.readyLine', { titles: row.readyTitles.join(', ') });
		}
		if (row.state === 'toBuy') return t('gifts.christmas.ideasOnly', { count: row.gifts.length });
		return row.lastYear === null
			? t('gifts.christmas.nothingYet')
			: t('gifts.christmas.nothingLastYear', { title: row.lastYear });
	}
</script>

<svelte:window
	onkeydown={(event) => {
		if (picking && event.key === 'Escape') picking = false;
	}}
	onpointerdown={(event) => {
		if (picking && pickForm && event.target instanceof Node && !pickForm.contains(event.target))
			picking = false;
	}}
/>

<section
	class="rounded-app bg-card p-4 shadow-card"
	data-testid="gift-christmas"
	aria-label={t('gifts.christmas.title')}
>
	<FormError message={error ?? formError} class="mb-2" data-testid="gift-christmas-error" />
	<h2 class="border-b border-border-subtle pb-1">
		<span class="block font-semibold text-fg">{t('gifts.christmas.title')}</span>
		<span class="block text-xs text-fg-muted">{day} · {distance}</span>
	</h2>
	{#if christmas.people.length === 0}
		<p class="mt-2 text-sm text-fg-muted" data-testid="gift-christmas-empty">
			{t('gifts.christmas.empty')}
		</p>
	{:else}
		<div
			class="mt-3 flex h-2 w-full overflow-hidden rounded-full"
			role="img"
			aria-label={t('gifts.christmas.barLabel', christmas.counts)}
			data-testid="gift-christmas-bar"
		>
			{#each segments as segment (segment.key)}
				<span class={segment.tone} style="width: {(segment.n * 100) / christmas.people.length}%"
				></span>
			{/each}
		</div>
		<p class="mt-1.5 text-xs text-fg-muted tabular-nums" data-testid="gift-christmas-counts">
			{t('gifts.christmas.counts', christmas.counts)}
		</p>
		<ul class="mt-1">
			{#each christmas.people as row (row.contactId)}
				<ChristmasPersonRow
					{row}
					line={line(row)}
					chipClass={chip[row.state]}
					chipText={t(`gifts.christmas.state.${row.state}`)}
					{today}
					onError={(message) => (error = message)}
				/>
			{/each}
		</ul>
	{/if}
	{#if picking}
		<form
			bind:this={pickForm}
			method="POST"
			action="?/putOnList"
			class="mt-2"
			use:enhance={({ formData }) => {
				error = null;
				const contactId = String(formData.get('contactId') ?? '');
				const who = people.find((p) => p.id === contactId);
				const before = entryBeforePutOn(christmas.offIds, contactId);
				return async ({ result, update }) => {
					if (result.type === 'failure') {
						error = refusalOf(result.data) ?? t('errors.gift.couldNotSave');
						return;
					}
					picking = false;
					pickedIds = [];
					await update();
					if (result.type !== 'redirect' || !who) return;
					removals.notify(
						t('gifts.christmas.isOn', { name: who.firstName?.trim() || who.displayName }),
						() =>
							void postListAction(undoListAction(before), contactId).then(async (ok) => {
								await invalidateAll();
								if (!ok) error = t('errors.gift.couldNotSave');
							})
					);
				};
			}}
		>
			<PersonSearchSelect
				id={pickId}
				people={pool}
				name="contactId"
				bind:selectedIds={pickedIds}
				placeholder={t('gifts.christmas.pick')}
				onPick={() => void tick().then(() => pickForm?.requestSubmit())}
			/>
		</form>
	{:else}
		<Button
			variant="ghost"
			size="sm"
			icon="add"
			class="mt-2"
			disabled={offline}
			title={offline ? t('share.blocked.offline') : undefined}
			data-testid="gift-christmas-someone"
			onclick={() => void openPicker()}
		>
			{t('gifts.christmas.someoneElse')}
		</Button>
	{/if}
</section>
