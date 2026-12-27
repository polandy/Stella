<script lang="ts">
	import { accentChipStyle } from '#lib/design/tokens.js';
	import { tagAccent } from '#lib/hashtags/hashtags.js';
	import { tagsToSave, type KnownTag } from '#lib/hashtags/picker.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';

	// What the text will be filed under, read as the server reads it (docs/dev/02 §2.20.2); without a tag, how to add one.
	interface Props {
		body: string;
		known: readonly KnownTag[];
		/** What stands there while the text has no tag; how to add one by default. */
		hint?: string | undefined;
	}
	let { body, known, hint }: Props = $props();

	const t = useTranslate();
	const tags = $derived(tagsToSave(body, known));
</script>

<!-- As tall as a chip from the start, so the first tag moves nothing. -->
<p
	class="flex min-h-5 flex-wrap items-center gap-1.5 text-xs text-fg-subtle"
	data-testid="tags-line"
>
	{#if tags.length}
		<span>{t('composer.tagsLine')}</span>
		{#each tags as tag (tag.name)}
			<span
				class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium"
				style={accentChipStyle(tagAccent(tag.name))}
			>
				#{tag.name}
				{#if tag.isNew}<span class="font-normal text-fg-muted">
						· {t('composer.newTagShort')}
					</span>{/if}
			</span>
		{/each}
	{:else}
		<span>{hint ?? t('composer.tagsHint')}</span>
	{/if}
</p>
