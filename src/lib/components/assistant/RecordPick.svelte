<script lang="ts">
	import { recordLabel, type RecordEntry } from '#lib/assistant/records.js';
	import { fullDay } from '#lib/assistant/when.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { hasMessage } from '#lib/i18n/translate.js';

	// The question when several records fit the words (docs/dev/02 §2.28.13): each one with where it stands and when it was noted.

	interface Props {
		records: readonly RecordEntry[];
		/** The id picked; empty while none is. */
		picked: string;
		label: string;
		disabled: boolean;
		onpick: (id: string) => void;
	}
	let { records, picked, label, disabled, onpick }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;

	// A kind has only the stages it can be in.
	const stageOf = ({ kind, stage }: RecordEntry) => {
		const key = `assistant.record.stage.${kind}.${stage}`;
		return hasMessage(key) ? t(key) : '';
	};
	// A moment is told by the day it is about.
	const detail = (entry: RecordEntry) =>
		entry.kind === 'moment'
			? fullDay(i18n, entry.notedOn)
			: t('assistant.record.noted', { stage: stageOf(entry), on: fullDay(i18n, entry.notedOn) });
</script>

<div class="flex flex-col gap-2" role="group" aria-label={label} data-testid="record-pick">
	{#each records as entry (entry.id)}
		<button
			type="button"
			{disabled}
			aria-pressed={entry.id === picked}
			onclick={() => onpick(entry.id)}
			class="tap-target flex min-h-11 w-full flex-col items-start rounded-app border px-3 py-1.5 text-left text-sm break-words text-fg hover:bg-primary-soft disabled:opacity-60 {entry.id ===
			picked
				? 'border-primary bg-primary-soft font-semibold'
				: 'border-border bg-card'}"
		>
			<span class="max-w-full">{recordLabel(entry, t)}</span>
			<span class="text-xs font-normal text-fg-muted">{detail(entry)}</span>
		</button>
	{/each}
</div>
