<script lang="ts">
	// Fixture for magic-strings.test.ts: a .svelte file counts too, script and template.
	let { on }: { on: boolean } = $props();
	const fallback = 'script-literal';
</script>

<p class={on ? 'class-literal' : ''}>{on ? 'svelte-literal' : fallback}</p>
