<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import { reveal } from '#lib/motion/motion.svelte.js';
	import { contactSectionPath } from '#lib/people/sections.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { PageData } from '../../../routes/(app)/$types';

	let { suggestion }: { suggestion: PageData['linkSuggestion'] } = $props();

	const t = useTranslate();
	let dismissed = $state(false);
</script>

{#if suggestion && !dismissed}
	<div
		transition:reveal
		class="flex items-center gap-3 rounded-app border border-success/35 bg-success/10 px-4 py-2.5 text-sm text-fg"
		role="status"
	>
		<div class="flex-1">
			<b class="font-semibold">
				{t('home.link.question', { a: suggestion.a.name, b: suggestion.b.name })}
			</b>
			<span class="block text-xs text-fg-muted">{t('home.link.hint')}</span>
		</div>
		<Button
			variant="primary"
			size="sm"
			href={contactSectionPath(suggestion.a.id, 'relationships', `relate=${suggestion.b.id}`)}
		>
			{t('home.link.confirm')}
		</Button>
		<Button variant="ghost" size="sm" href="/" onclick={() => (dismissed = true)}>
			{t('home.link.notNow')}
		</Button>
	</div>
{/if}
