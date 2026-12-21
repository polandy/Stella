<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import type { GiftState } from '#lib/gifts/gifts.js';
	import type { GiverView } from '#lib/gifts/giver.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import RemoveButton from '#lib/components/ui/RemoveButton.svelte';
	import GiftBoughtButton from './GiftBoughtButton.svelte';

	// A gift row's actions (docs/dev/02 §2.25.9, §2.25.12): *Besorgt…* if ours, else *Erledigt* (D17); a bought one may go to someone else (D22), or back to the stock it came from (§2.25.17).
	interface Props {
		gift: { id: string; title: string; state: GiftState; giver: GiverView; fromStock: boolean };
		/** The household hands it over itself (`handsOver`). */
		ours: boolean;
		onStart: (mode: 'buy' | 'give' | 'assign' | 'move') => void;
		onAway: (away: boolean) => void;
	}
	let { gift, ours, onStart, onAway }: Props = $props();

	const t = useI18n().t;
</script>

<!-- Outlined, not filled: one per idea, so a list of them must not shout over the card's own add actions. -->
<div class="mt-2 flex flex-wrap gap-2">
	{#if gift.state === 'idea' && ours}
		<Button
			variant="secondary"
			size="sm"
			type="button"
			icon="bought"
			onclick={() => onStart('buy')}
			data-testid="gift-buy-open"
		>
			{t('gifts.buy.open')}
		</Button>
	{:else if gift.state === 'idea'}
		<GiftBoughtButton {gift} bought word="done" {onAway} />
	{/if}
	<Button variant="secondary" size="sm" type="button" onclick={() => onStart('give')}>
		{t('gifts.markGiven.open')}
	</Button>
	<Button
		variant="secondary"
		size="sm"
		type="button"
		onclick={() => onStart('assign')}
		data-testid="gift-assign-open"
	>
		{t(gift.giver.kind === 'none' ? 'gifts.assign.open' : 'gifts.assign.change')}
	</Button>
	{#if gift.state === 'bought'}
		<Button
			variant="secondary"
			size="sm"
			type="button"
			onclick={() => onStart('move')}
			data-testid="gift-move-open"
		>
			{t('gifts.move.open')}
		</Button>
		{#if gift.fromStock}
			<!-- Still in the cupboard: the gift goes and its piece is free again (§2.25.17). -->
			<RemoveButton
				kind="gift"
				id={gift.id}
				action="?/removeGift"
				fields={{ giftId: gift.id }}
				label={t('gifts.stock.back')}
				removed={t('gifts.stock.backDone', { title: gift.title })}
				spelled
				icon="stored"
			/>
		{:else}
			<GiftBoughtButton {gift} bought={false} word={ours ? 'bought' : 'done'} {onAway} />
		{/if}
	{/if}
</div>
