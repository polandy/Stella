<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import type { SelectablePerson } from '#lib/people/select.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { onMount, tick } from 'svelte';
	import QuickGiftForm from './QuickGiftForm.svelte';
	import QuickTodoForm from './QuickTodoForm.svelte';

	// *Or use a form:* under the write field (docs/dev/02 §2.22.1); the composer hides its field while `open` names one.
	interface Props {
		open: 'gift' | 'todo' | null;
		people: SelectablePerson[];
		/** The person whose page this is. */
		presetId: string | null;
		today: string;
		/** Reloads the page's data, and closes a phone's sheet. */
		onsaved: () => Promise<void>;
	}
	let { open = $bindable(), people, presetId, today, onsaved }: Props = $props();

	const t = useTranslate();
	const removals = useRemovals();
	const uid = $props.id();

	// Without script a chip would do nothing, so the row waits for it.
	let scripted = $state(false);
	onMount(() => {
		scripted = true;
	});

	const CHIPS = ['gift', 'todo'] as const;

	async function cancel() {
		const was = open;
		open = null;
		await tick();
		document.getElementById(`${uid}-${was}`)?.focus();
	}

	async function saved(
		key: 'home.forms.ideaNoted' | 'home.forms.todoSaved',
		person: SelectablePerson,
		href: string
	) {
		// Read before the reload, which may take this component with the sheet.
		const text = t(key, { name: person.firstName ?? person.displayName });
		const label = t('home.forms.open');
		open = null;
		await onsaved();
		removals.notifyWithLink(text, { label, href });
	}
</script>

{#if open === 'gift'}
	<QuickGiftForm
		{people}
		{presetId}
		{today}
		oncancel={cancel}
		onsaved={(person, href) => void saved('home.forms.ideaNoted', person, href)}
	/>
{:else if open === 'todo'}
	<QuickTodoForm
		{people}
		{presetId}
		{today}
		oncancel={cancel}
		onsaved={(person, href) => void saved('home.forms.todoSaved', person, href)}
	/>
{:else if scripted}
	<div class="flex flex-wrap items-center gap-2 px-1 pt-2 text-sm" data-testid="quick-forms">
		<span class="text-fg-muted">{t('home.forms.or')}</span>
		{#each CHIPS as kind (kind)}
			<button
				id="{uid}-{kind}"
				type="button"
				onclick={() => (open = kind)}
				class="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-fg hover:bg-card-hover pointer-coarse:min-h-11"
			>
				<Icon name={kind} size={14} />{t(`home.forms.${kind}`)}
			</button>
		{/each}
	</div>
{/if}
