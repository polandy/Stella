<script lang="ts">
	import { reveal } from '#lib/motion/motion.svelte.js';
	import Section from '#lib/components/ui/Section.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { ProfileRow } from '#lib/people/identity-card.js';
	import ContactFieldsRow from './ContactFieldsRow.svelte';
	import TagsRow from './TagsRow.svelte';
	import type { PersonForm, PersonPageData } from './types';

	// The card's rows without a fact (contact, tags, how we met); an empty one waits behind the quiet button.
	let {
		data,
		form,
		rows,
		metLine
	}: {
		data: PersonPageData;
		form: PersonForm;
		rows: ProfileRow[];
		/** How this person came into the household's life, as one line, or null. */
		metLine: string | null;
	} = $props();

	const t = useTranslate();
</script>

{#if rows.length > 0 || metLine}
	<div class="identity-rows grid gap-x-8" transition:reveal>
		{#each rows as row (row)}
			<!-- Rows the quiet button brings unfold in place (docs/dev/05 §5.11). -->
			<div data-identity-row={row} class="min-w-0" transition:reveal>
				{#if row === 'contact'}
					<ContactFieldsRow {data} {form} />
				{:else if row === 'tags'}
					<TagsRow {data} {form} />
				{/if}
			</div>
		{/each}
		{#if metLine}
			<div class="min-w-0">
				<Section as="row" title={t('contact.section.howWeMet')} startOpen>
					<p class="font-serif text-[15px] leading-relaxed text-fg">{metLine}</p>
				</Section>
			</div>
		{/if}
	</div>
{/if}

<style>
	/* Each row is its cell's first, so the line is drawn between cells here, and not over the second column once rows stand two abreast. */
	.identity-rows > :global(*) > :global(*) {
		border-top-width: 0;
	}
	.identity-rows > :global(* + *) {
		border-top: 1px solid var(--border-subtle);
	}
	@container facts (width >= 36rem) {
		.identity-rows > :global(:nth-child(2)) {
			border-top-width: 0;
		}
	}

	/* Subgrid shares columns, so every row's actions and "+" icons line up whatever each label's length; a non-Section row spans the pair. */
	.identity-rows {
		grid-template-columns: minmax(0, 1fr) auto;
	}
	@container facts (width >= 36rem) {
		.identity-rows {
			grid-template-columns: repeat(2, minmax(0, 1fr) auto);
		}
	}
	.identity-rows > :global(*) {
		display: grid;
		grid-column: span 2;
		grid-template-columns: subgrid;
		column-gap: 0.5rem;
		/* A neighbour's open form makes the grid row tall; this row stays at its top. */
		align-content: start;
	}
	.identity-rows > :global(*) > :global(*) {
		grid-column: 1 / -1;
	}
	.identity-rows > :global(*) > :global(section[data-row]) {
		grid-template-columns: subgrid;
	}
</style>
