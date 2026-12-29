<script lang="ts">
	import StockAssignSheet from '#lib/components/gifts/StockAssignSheet.svelte';
	import StockLine from '#lib/components/gifts/StockLine.svelte';
	import StockPickPanel from '#lib/components/gifts/StockPickPanel.svelte';
	import { presetOccasion } from '#lib/gifts/stock-pick.js';
	import type { OpenableCardProps } from './QuickActions.svelte';

	// The stock on the Gifts card (docs/dev/02 §2.25.17): the quiet line or the picker it opens, and *Assign…* with this person picked.
	interface Props {
		picking: boolean;
		data: OpenableCardProps['data'];
		form: OpenableCardProps['form'];
	}
	let { picking = $bindable(), data, form }: Props = $props();

	const c = $derived(data.contact);
	const pick = $derived(data.stockPick);

	let panel = $state<HTMLElement>();
	// Opened from the ⋯ menu it may stand below the fold.
	$effect(() => {
		panel?.scrollIntoView({ block: 'nearest' });
	});

	let assigningId = $state<string | null>(null);
	let assignOpen = $state(false);
	const assigning = $derived(
		pick
			? ([...pick.fitting, ...pick.others].find((item) => item.id === assigningId) ?? null)
			: null
	);
	function assign(id: string) {
		assigningId = id;
		assignOpen = true;
	}
	const preset = $derived({
		contactId: c.id,
		occasion: presetOccasion(pick?.next ?? null, c.recordedBirth, data.today)
	});
	const assignError = $derived(
		form && 'stockAssignError' in form && form.stockAssignError?.stockItemId === assigningId
			? form.stockAssignError.message
			: null
	);
	$effect(() => {
		if (assignError) assignOpen = true;
	});
</script>

{#if pick && picking}
	<div bind:this={panel}>
		{#key c.id}
			<StockPickPanel
				{pick}
				onAssign={assign}
				onClose={() => (picking = false)}
				askFor={data.assistant && data.user?.selfContactId !== c.id ? c.id : null}
			/>
		{/key}
	</div>
{:else if pick?.line}
	<StockLine count={pick.count} occasion={pick.line.occasion} onPick={() => (picking = true)} />
{/if}

<StockAssignSheet
	bind:open={assignOpen}
	item={assigning}
	people={data.people}
	household={data.householdGivers}
	selfContactId={data.user?.selfContactId ?? null}
	today={data.today}
	error={assignError}
	{preset}
	onAssigned={() => (picking = false)}
/>
