<script lang="ts">
	import type { ActionData, PageData } from './$types';
	import JournalPage from './JournalPage.svelte';

	let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

{#key data.contact.id}
	<JournalPage {data} {form} />
{/key}
