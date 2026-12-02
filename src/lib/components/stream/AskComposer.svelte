<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { QUESTION_LIMIT } from '#lib/assistant/ask-link.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { reachability } from '#lib/pwa/reachability.svelte.js';
	import { untrack } from 'svelte';
	import AskAnswer from './AskAnswer.svelte';
	import { Asker } from './ask.svelte.js';

	/*
	 * The composer's *Ask* mode (docs/dev/02 §2.28.8): a question about the records, answered by the
	 * household's model from what the member may read. It reads only and keeps nothing; out of
	 * reach it waits, as there is nothing to keep for later.
	 */
	interface Props {
		/** A question handed over from the command palette, asked at once. */
		asked?: string | null;
		autofocus?: boolean;
	}
	let { asked = null, autofocus = false }: Props = $props();

	const t = useTranslate();
	const asker = new Asker();
	let question = $state('');
	let field: HTMLTextAreaElement | undefined = $state();

	const canAsk = $derived(question.trim() !== '' && !asker.reading && reachability.reachable);

	$effect(() => {
		if (!asked) return;
		// Only a new question asks: the asker's own state must not ask again.
		untrack(() => {
			question = asked;
			void asker.run(asked);
		});
	});
	$effect(() => {
		if (autofocus && !asked) field?.focus();
	});

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (canAsk) void asker.run(question);
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
			event.preventDefault();
			if (canAsk) void asker.run(question);
		}
	}
</script>

<form
	onsubmit={submit}
	class="flex flex-col rounded-app bg-card shadow-card transition-shadow focus-within:ring-2 focus-within:ring-primary/40"
	data-testid="ask-composer"
>
	<div class="flex items-start gap-3 p-3 pb-2">
		<span
			class="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary"
		>
			<Icon name="sparkle" size={18} />
		</span>
		<textarea
			bind:this={field}
			bind:value={question}
			name="question"
			maxlength={QUESTION_LIMIT}
			rows="2"
			placeholder={t('assistant.ask.placeholder')}
			aria-label={t('assistant.ask.label')}
			onkeydown={onKeydown}
			class="min-h-14 flex-1 resize-y bg-transparent font-serif text-[17px] leading-relaxed text-fg outline-none placeholder:text-fg-subtle"
		></textarea>
	</div>

	<div aria-live="polite">
		{#if asker.error !== null}
			<FormError message={asker.error || t('assistant.ask.failed')} class="mx-3 mb-2" />
		{/if}
		{#if asker.answer}
			<AskAnswer answer={asker.answer} onclose={() => asker.close()} />
		{/if}
	</div>

	<div class="flex flex-wrap items-center gap-2 border-t border-border-subtle px-3 py-2">
		<p class="min-w-0 flex-1 text-xs text-fg-muted">{t('assistant.ask.hint')}</p>
		<Button variant="primary" disabled={!canAsk} aria-busy={asker.reading} data-testid="ask-submit">
			{asker.reading
				? t('assistant.ask.reading')
				: reachability.reachable
					? t('assistant.ask.submit')
					: t('assistant.ask.needsConnection')}
			<!-- A keyboard's shortcut; a touch screen has no keys to press (docs/dev/05 §5.7). -->
			<kbd
				class="rounded border border-primary-fg/40 px-1 text-[10px] font-medium opacity-75 pointer-coarse:hidden"
			>
				⌘⏎
			</kbd>
		</Button>
	</div>
</form>
