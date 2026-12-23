<script lang="ts">
	import { goto } from '$app/navigation';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { PEOPLE_VIEWS, peopleViewPath, type PeopleView } from '#lib/people/views.js';

	// The strip over People's three views (docs/dev/05 §5.4), each a page of its own.
	let { chosen }: { chosen: PeopleView } = $props();

	const t = useI18n().t;

	async function choose(view: PeopleView) {
		if (view === chosen) return;
		await goto(peopleViewPath(view));
		// The new page has a new strip; the arrow keys go on from its chosen tab.
		document.getElementById(`people-view-${view}`)?.focus();
	}
</script>

<Tabs
	tabs={PEOPLE_VIEWS}
	{chosen}
	onchoose={choose}
	href={(view) => (view === chosen ? null : peopleViewPath(view))}
	label={t('contacts.views')}
	idPrefix="people-view"
	panel="people-view-panel"
	class="shrink-0 overflow-x-auto"
	itemClass="pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
	testid="people-views"
>
	{#snippet content(view)}{t(`contacts.views.${view}`)}{/snippet}
</Tabs>
