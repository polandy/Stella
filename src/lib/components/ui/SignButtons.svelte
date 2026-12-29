<script lang="ts">
	import Icon from './Icon.svelte';
	import { useI18n } from '#lib/i18n/context.svelte.js';

	// `@` and `#` in the bar of a moment's Focus (docs/dev/05 §5.7), for a phone, whose keyboard hides both.
	let { ontype }: { ontype: (sign: '@' | '#') => void } = $props();

	const t = useI18n().t;
	const signs = $derived([
		{ sign: '@', icon: 'mention', label: t('journal.focus.mention') },
		{ sign: '#', icon: 'hashtag', label: t('journal.focus.tag') }
	] as const);
</script>

{#each signs as { sign, icon, label } (sign)}
	<!-- The press leaves the cursor in the text, so a phone's keyboard stays up. -->
	<button
		type="button"
		class="tap-target grid size-8 place-items-center rounded-full text-fg-muted transition-colors hover:bg-card-hover hover:text-fg"
		aria-label={label}
		title={label}
		onmousedown={(event) => event.preventDefault()}
		onclick={() => ontype(sign)}
	>
		<Icon name={icon} size={17} />
	</button>
{/each}
