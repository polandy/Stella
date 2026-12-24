<script lang="ts">
	import { goto } from '$app/navigation';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import {
		giftListPath,
		GIFT_LIST_TABS,
		type GiftListTab
	} from '#lib/gifts/list-view-preference.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';

	// The gift list's tabs (docs/dev/02 §2.25.6, §2.25.17): the two views of the ideas switch in place on `/gifts`, the stock is a page of its own.
	interface Props {
		chosen: GiftListTab;
		/** Items with something free, the Stock tab's number; none shows no number. */
		stockFree: number;
		/** Switches the view in place; without it every other tab is a link. */
		onchoose?: (view: Exclude<GiftListTab, 'stock'>) => void;
	}
	let { chosen, stockFree, onchoose }: Props = $props();

	const t = useI18n().t;

	/** A tab is a link unless this page switches to it in place. */
	const linkOf = (tab: GiftListTab): string | null =>
		tab === chosen || (onchoose && tab !== 'stock') ? null : giftListPath(tab);

	function choose(tab: GiftListTab) {
		if (onchoose && tab !== 'stock') return onchoose(tab);
		if (tab !== chosen) void goto(giftListPath(tab));
	}
</script>

<Tabs
	tabs={GIFT_LIST_TABS}
	{chosen}
	onchoose={choose}
	href={linkOf}
	label={t('gifts.list.view')}
	idPrefix="gift-list-view"
	panel="gift-list-panel"
	class="mt-1"
	itemClass="max-[26rem]:px-2"
	testid="gift-list-view"
>
	{#snippet content(which)}
		{t(`gifts.list.view.${which}`)}{#if which === 'stock' && stockFree > 0}<span
				class="ml-1.5 text-fg-subtle tabular-nums"
				data-testid="gift-list-stock-free"
			>
				{stockFree}
			</span>{/if}
	{/snippet}
</Tabs>
