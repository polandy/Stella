<script lang="ts">
	import PersonPage from './PersonPage.svelte';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<!-- Keyed: an open form or a draft about one person never follows to the next (docs/dev/02 §2.2). -->
{#key data.contact.id}
	<PersonPage {data} {form} />
{/key}
