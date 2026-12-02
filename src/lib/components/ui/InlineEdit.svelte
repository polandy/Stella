<script lang="ts">
	import { FIELD } from '#lib/components/ui/field.js';
	import FormError from '#lib/components/ui/FormError.svelte';
	import { enhance } from '#lib/forms/enhance.js';
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { PENCIL_AT_VALUE_END, VALUE_WITH_PENCIL } from '#lib/components/ui/edit-pencil.js';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { savedEnhance } from '#lib/undo/saved.js';
	import { FocusReturn } from '#lib/ui/focus-return.svelte.js';

	// Edit one line in place (docs/dev/05 §5.7): Enter saves, Escape restores; a real form, so without script the field is always open; only a save changes the page, so cancel needs no undo.
	interface Props {
		/** The action to post to, e.g. `?/editProfile`. */
		action: string;
		/** The field being edited, and the current value. */
		name: string;
		value: string;
		/** Fields the action needs that this control does not edit. */
		extra?: Record<string, string>;
		/** What a screen reader hears on the trigger, e.g. "Edit name". */
		label: string;
		placeholder?: string;
		/** An error from the last save; keeps the editor open so the message has a home. */
		error?: string | null;
		/** Larger type for the person's name; the description stays body-sized. */
		heading?: boolean;
		/** Shown in place of an empty value, e.g. "Add a description"; defaults to *Add*. */
		empty?: string;
		/** The pencil at full strength always, for a value that does not look editable, like a small heading. */
		pencil?: boolean;
		/** Two lines on a phone, in full from `md`, for a value worth reading whole. */
		clamp?: boolean;
		/** Classes for the value as read, when it is styled unlike the field it opens into. */
		valueClass?: string;
	}
	let {
		action,
		name,
		value,
		extra = {},
		label,
		placeholder = '',
		error = null,
		heading = false,
		empty,
		pencil = false,
		clamp = false,
		valueClass = ''
	}: Props = $props();

	const t = useTranslate();
	const uid = $props.id();
	const errorId = `${uid}-error`;
	const emptyLabel = $derived(empty ?? t('common.add'));

	let editing = $state(false);
	// Seeded on each open: a page update while open must not overwrite the draft.
	let draft = $state('');
	let field = $state<HTMLInputElement | null>(null);
	const open = $derived(editing || error !== null);
	// Saving says *Saved* in the toast region like every other form (docs/dev/05 §5.7).
	const saved = savedEnhance(useRemovals(), t('components.saved'), () => (editing = false));

	function start() {
		draft = value;
		editing = true;
	}

	function cancel() {
		editing = false;
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			cancel();
		}
	}

	// Focus the field the moment it appears, so the click lands in the text.
	$effect(() => {
		if (open) field?.focus();
	});

	// Focus returns here when the field goes, so the next Tab carries on from here (WCAG 2.4.3).
	let trigger = $state<HTMLButtonElement | null>(null);
	const focusBack = new FocusReturn(() => trigger);
	$effect(() => {
		focusBack.follow(open);
	});
</script>

{#if open}
	<form
		method="POST"
		{action}
		class="flex items-center gap-2 pointer-coarse:gap-3"
		use:enhance={saved}
		onfocusin={focusBack.focusin}
		onfocusout={focusBack.focusout}
	>
		{#each Object.entries(extra) as [key, val] (key)}
			<input type="hidden" name={key} value={val} />
		{/each}
		<input
			bind:this={field}
			bind:value={draft}
			{name}
			{placeholder}
			aria-label={label}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={error ? errorId : undefined}
			onkeydown={onKeydown}
			class="{FIELD} min-w-0 flex-1 px-2 py-1 pointer-coarse:min-h-11 {heading
				? ''
				: 'pointer-coarse:text-base'}"
			class:text-2xl={heading}
			class:font-semibold={heading}
		/>
		<Button
			variant="primary"
			size="sm"
			class="pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:px-4"
		>
			{t('common.save')}
		</Button>
		<Button
			variant="ghost"
			size="sm"
			type="button"
			class="pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:px-4"
			onclick={cancel}
		>
			{t('common.cancel')}
		</Button>
	</form>
	<FormError message={error} id={errorId} variant="inline" class="mt-1" />
{:else}
	<!-- Named by the value, never an `aria-label`: inside the page's `h1` a label would replace the heading's name. -->
	<button
		bind:this={trigger}
		type="button"
		onclick={start}
		title={label}
		class="group/inline -mx-1 flex max-w-full items-center gap-1.5 rounded-control px-1 text-left transition-colors hover:bg-card-hover pointer-coarse:min-h-11"
		class:min-h-8={pencil}
	>
		<!-- No whitespace before the pencil, which would join a heading's text; a clamped value holds the pencil inside it, after the last word (docs/dev/05 §5.7). -->
		{#if value && clamp}
			<span
				class="line-clamp-2 md:line-clamp-none {valueClass}"
				class:text-2xl={heading}
				class:font-semibold={heading}
			>
				<span class={VALUE_WITH_PENCIL}>
					<Icon
						name="rename"
						size={14}
						class={pencil ? 'absolute right-0 bottom-[0.2em] text-fg-subtle' : PENCIL_AT_VALUE_END}
					/>{value}
				</span>
			</span>
		{:else}
			{#if value}
				<span class="truncate {valueClass}" class:text-2xl={heading} class:font-semibold={heading}>
					{value}
				</span>
			{:else}
				<span class="text-fg-subtle">{emptyLabel}</span>
			{/if}{#if pencil}<Icon name="rename" size={14} class="text-fg-subtle" />{:else}<Icon
					name="rename"
					size={14}
					class="edit-pencil"
				/>{/if}
		{/if}
	</button>
{/if}
