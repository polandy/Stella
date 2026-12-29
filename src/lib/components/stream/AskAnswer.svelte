<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import PrivateMark from '#lib/components/ui/PrivateMark.svelte';
	import type { IconName } from '#lib/components/ui/icons.js';
	import { lookedUpParts, type AskAnswer } from '#lib/assistant/ask-answer.js';
	import type { RecordKind } from '#lib/assistant/ask-records.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';

	// *Ask*'s answer (docs/dev/02 §2.28.8) with the records it cites and what was looked up, so the member can check it.
	let { answer, onclose, canSave }: { answer: AskAnswer; onclose: () => void; canSave: boolean } =
		$props();

	const t = useTranslate();
	const ICON: Record<RecordKind, IconName> = {
		person: 'people',
		note: 'note',
		gift: 'gift',
		moment: 'journal',
		todo: 'todo',
		plan: 'explore',
		date: 'calendar',
		stock: 'stored'
	};
	const lookedUp = $derived(
		lookedUpParts(answer.lookedUp, {
			person: (name) => name,
			upcoming: (days) => t('assistant.ask.lookup.upcoming', { days }),
			search: (words) => t('assistant.ask.lookup.search', { words })
		})
	);
</script>

<section
	aria-labelledby="ask-answer-heading"
	class="mx-3 mb-2 rounded-app border border-border-subtle bg-bg p-3"
	data-testid="ask-answer"
>
	<div class="flex items-center gap-2">
		<h2 id="ask-answer-heading" class="text-xs font-semibold tracking-wide text-fg-muted uppercase">
			{t('assistant.ask.answer')}
		</h2>
		<button
			type="button"
			onclick={onclose}
			aria-label={t('assistant.ask.close')}
			class="tap-target ml-auto grid place-items-center rounded-control text-fg-subtle hover:text-fg"
		>
			<Icon name="remove" size={16} />
		</button>
	</div>
	<p class="mt-1 font-serif text-[17px] leading-relaxed whitespace-pre-line text-fg">
		{answer.text}
	</p>
	{#if answer.sources.length}
		<h3 class="mt-3 text-xs font-medium text-fg-muted">{t('assistant.ask.sources')}</h3>
		<ul class="mt-1 flex flex-wrap gap-1.5" data-testid="ask-sources">
			{#each answer.sources as source, index (index)}
				<li class="min-w-0">
					<a
						href={source.href}
						class="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-sm text-fg hover:border-primary/50"
					>
						<Icon name={ICON[source.kind]} size={14} />
						<span class="truncate">
							{source.label ||
								(source.occasion ? t(`assistant.ask.occasion.${source.occasion}`) : '')}
						</span>
						{#if source.kind !== 'person' && source.person}
							<span class="shrink-0 text-fg-subtle">· {source.person}</span>
						{/if}
						{#if source.private}<PrivateMark />{/if}
					</a>
				</li>
			{/each}
		</ul>
	{/if}
	<p class="mt-3 text-xs text-fg-subtle" data-testid="ask-looked-up">
		{lookedUp.length
			? t('assistant.ask.lookedUp', { what: lookedUp.join(' · ') })
			: t('assistant.ask.lookedUpNothing')}
	</p>
	<!-- A submit of the moment's form: the question stays the member's text and is kept as written. -->
	<div class="mt-2 flex justify-end">
		<Button variant="ghost" size="sm" type="submit" disabled={!canSave} data-testid="answer-save">
			{t('assistant.saveMoment')}
		</Button>
	</div>
</section>
