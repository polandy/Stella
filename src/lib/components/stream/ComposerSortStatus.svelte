<script lang="ts">
	// Under the field while *Sort it out* waits, and what to do when it failed (docs/dev/02 §2.28.1): the region stays mounted so the words it gains are announced.
	import type { SortWaiting } from '#lib/assistant/waiting.js';
	import Button from '#lib/components/ui/Button.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import Spinner from '#lib/components/ui/Spinner.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';

	interface Props {
		reading: boolean;
		waiting: SortWaiting;
		/** Why the last try failed, `''` when the server said nothing, `null` when it did not fail. */
		error: string | null;
		/** Offers to save the moment as written; false while no proposals could be taken anyway or it cannot be saved. */
		canSaveWithout: boolean;
		/** Whether Try again may send: the text is not empty, not being saved, and the server is reachable. */
		canRetry: boolean;
		oncancel: () => void;
		onretry: () => void;
	}

	let { reading, waiting, error, canSaveWithout, canRetry, oncancel, onretry }: Props = $props();
	const t = useTranslate();
</script>

<div role="status">
	{#if reading}
		<div
			data-testid="sort-status"
			class="mx-3 mb-2 flex items-center gap-2.5 rounded-control bg-primary-soft/40 px-3 py-2 text-sm text-fg"
		>
			<Spinner />
			<p class="flex-1">
				{waiting.slow
					? t('assistant.wait.slow', { seconds: waiting.seconds })
					: t('assistant.wait.reading')}
			</p>
			<Button
				variant="ghost"
				size="sm"
				type="button"
				label={t('assistant.wait.cancel')}
				onclick={oncancel}
			>
				{t('common.cancel')}
			</Button>
		</div>
	{/if}
</div>
{#if error !== null}
	<div class="mx-3 mb-2 flex flex-col gap-2" data-testid="sort-failed">
		<FormError message={error || t('assistant.error.failed')} />
		<div class="flex flex-wrap gap-2">
			<Button variant="secondary" size="sm" type="button" disabled={!canRetry} onclick={onretry}>
				{t('assistant.retry')}
			</Button>
			{#if canSaveWithout}
				<Button variant="ghost" size="sm" type="submit">{t('assistant.saveWithout')}</Button>
			{/if}
		</div>
	</div>
{/if}
