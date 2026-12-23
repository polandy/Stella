<script lang="ts">
	import { goto } from '$app/navigation';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import { COMING_VIEWS, comingViewPath, type ComingView } from '#lib/calendar/coming-views.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';

	// The strip over Coming up's four views (docs/dev/05 §5.4), each a page of its own.
	let { chosen }: { chosen: ComingView } = $props();

	const t = useI18n().t;

	async function choose(view: ComingView) {
		if (view === chosen) return;
		await goto(comingViewPath(view));
		// The new page has a new strip; the arrow keys go on from its chosen tab.
		document.getElementById(`coming-view-${view}`)?.focus();
	}
</script>

<Tabs
	tabs={COMING_VIEWS}
	{chosen}
	onchoose={choose}
	href={(view) => (view === chosen ? null : comingViewPath(view))}
	label={t('coming.views')}
	idPrefix="coming-view"
	panel="coming-view-panel"
	class="shrink-0 overflow-x-auto max-[22.5rem]:gap-0.5 max-[22.5rem]:p-0.5"
	itemClass="max-sm:px-2 max-[25rem]:text-xs max-[22.5rem]:px-1 pointer-coarse:inline-flex pointer-coarse:min-w-6 pointer-coarse:justify-center pointer-coarse:min-h-11 pointer-coarse:items-center"
	testid="coming-views"
>
	{#snippet content(view)}{t(`coming.views.${view}`)}{/snippet}
</Tabs>
