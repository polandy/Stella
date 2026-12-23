<script lang="ts">
	import FormError from '#lib/components/ui/FormError.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';
	import { tick, untrack, type Snippet } from 'svelte';
	import Button from './Button.svelte';
	import Icon from './Icon.svelte';
	import { FIELD_SELECTOR, firstField } from './first-field';
	import { FocusReturn } from '#lib/ui/focus-return.svelte.js';
	import { reveal } from '#lib/motion/motion.svelte.js';
	import { settleOpenedForm, showOpenedForm } from '#lib/motion/scroll.svelte.js';
	import { openedFormGlide } from '#lib/motion/motion.js';
	import type { IconName } from './icons';

	// A card with one thing and one way to add to it (docs/dev/05 §5.5): the form is closed until asked for, opens under its header, and opens itself after a failed validation; `as="row"` is the same without the card.
	interface Props {
		/** Omit where the surrounding card already names the section, so it is not said twice. */
		title?: string;
		/** `row` renders as a disclosure line inside another card instead of a card of its own. */
		as?: 'card' | 'row';
		/** The anchor a link may point at (docs/dev/05 §5.5); cards only. */
		id?: string;
		/** What a closed row is worth reading for — a value or a short list. Rows only. */
		summary?: string;
		/** Rows only: the caller answers whether there is anything in it, so an empty row folds away. */
		startOpen?: boolean;
		/** Shown next to the title when the section holds something countable. */
		count?: number;
		/** Label for the disclosure button; omit for a section nothing can be added to. */
		addLabel?: string;
		addIcon?: IconName;
		/** An error from the last submit: keeps the form open so the message has a home. */
		error?: string | null;
		/** A second action for the header, e.g. a link elsewhere. */
		action?: Snippet;
		/** After the add button, last in the header: a ⋯ menu of the card's rarer actions. */
		menu?: Snippet;
		/** The add button as an icon alone, for a header that also holds a ⋯ and *Edit* (docs/dev/05 §5.5). */
		iconAdd?: boolean;
		/** Bindable, so another control — a hero button, say — can open the form. */
		open?: boolean;
		children: Snippet;
		/** The form revealed by the disclosure button. */
		editor?: Snippet;
		/** Cards only: given, the empty card stands as one line until its form opens (docs/dev/05 §5.5). */
		empty?: string;
		/** Cards only: last in either shape, so a late arrival does not reshape a card already read (docs/dev/05 §5.5). */
		footer?: Snippet;
	}
	let {
		title,
		as = 'card',
		id,
		summary,
		startOpen = false,
		count,
		addLabel,
		addIcon = 'add',
		error = null,
		action,
		menu,
		iconAdd = false,
		open = $bindable(false),
		children,
		editor,
		empty,
		footer
	}: Props = $props();

	const t = useTranslate();
	const expanded = $derived(open || error !== null);
	// The header stays one element when the form opens, so the pressed add button becomes Cancel and focus never falls off.
	const line = $derived(empty !== undefined && !expanded);
	// An open form pulls a row open, so a failed validation is never announced behind a fold.
	let unfolded = $state(untrack(() => startOpen));
	const shown = $derived(as === 'card' || unfolded || expanded);

	let card: HTMLElement | undefined = $state();
	let form: HTMLDivElement | undefined = $state();
	// Only an opening moves the cursor in; a form rendered open by a failed validation keeps the reader on the error.
	let wasExpanded = false;
	// A save or a cancel closes the form under the cursor; focus goes back to its button.
	const focusBack = new FocusReturn(() =>
		card?.querySelector<HTMLElement>('[data-section-toggle]')
	);

	function toggle() {
		open = !expanded;
	}

	// Watches the state, not the button, so a form opened from elsewhere is caught too.
	$effect(() => {
		const justOpened = expanded && !wasExpanded && error === null;
		const justClosed = !expanded && wasExpanded;
		if (expanded && !wasExpanded) openGlide.opening();
		wasExpanded = expanded;
		if (justClosed) {
			focusBack.closed();
			return;
		}
		if (!justOpened || !form) return;
		void tick().then(() => {
			if (!card) return;
			openGlide.opened(
				showOpenedForm(
					card,
					firstField([...(form?.querySelectorAll<HTMLElement>(FIELD_SELECTOR) ?? [])])
				)
			);
		});
	});

	// Opening glides the card into view as every card form does (docs/dev/05 §5.11).
	const openGlide = openedFormGlide();
	function keepFormInView() {
		settleOpenedForm(card, form, openGlide.settle());
	}

	// Escape closes and refocuses the opener, unless a control inside used it or the form is only open for a failed validation.
	function onKeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || event.defaultPrevented || error !== null) return;
		event.preventDefault();
		open = false;
		card?.querySelector<HTMLElement>('[data-section-toggle]')?.focus();
	}
</script>

{#snippet disclosure()}
	{#if editor && addLabel && iconAdd}
		<Button
			type="button"
			variant="ghost"
			size="sm"
			icon={expanded ? 'remove' : addIcon}
			label={expanded ? t('common.cancel') : addLabel}
			title={expanded ? t('common.cancel') : addLabel}
			onclick={toggle}
			aria-expanded={expanded}
			data-section-toggle
		/>
	{:else if editor && addLabel}
		<Button
			type="button"
			variant="ghost"
			size="sm"
			icon={expanded ? 'remove' : addIcon}
			onclick={toggle}
			aria-expanded={expanded}
			data-section-toggle
		>
			{expanded ? t('common.cancel') : addLabel}
		</Button>
	{/if}
{/snippet}

<!-- The form sits above the content, where its button is; the handler is on a plain box so Escape reaches it from any field. -->
{#snippet body()}
	{#if expanded && editor}
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
		<div
			bind:this={form}
			transition:reveal
			onintroend={keepFormInView}
			role="group"
			onkeydown={onKeydown}
			onfocusin={focusBack.focusin}
			onfocusout={focusBack.focusout}
			class={empty === undefined ? 'mb-3 border-b border-border-subtle pb-3' : undefined}
		>
			<FormError message={error} class="mb-3" />
			{@render editor()}
		</div>
	{/if}

	{@render children()}
{/snippet}

{#if as === 'row'}
	<!-- Two columns, so a list can make it a subgrid and every row's actions start at one edge (docs/dev/05 §5.5). -->
	<section
		bind:this={card}
		data-row={title}
		class="grid scroll-mt-4 grid-cols-[minmax(0,1fr)_auto] content-start items-center gap-x-2 border-t border-border-subtle first:border-t-0"
	>
		<button
			type="button"
			onclick={() => (unfolded = !shown)}
			aria-expanded={shown}
			class="flex min-w-0 items-center gap-2 py-2 text-left text-sm text-fg"
		>
			<span
				class="text-fg-subtle transition-transform duration-(--motion-expand) ease-standard"
				class:rotate-90={shown}
			>
				<Icon name="forward" size={13} />
			</span>
			<span class="font-medium">{title}</span>
			{#if count !== undefined}<span class="text-fg-subtle">{count}</span>{/if}
			{#if summary && !shown}
				<span class="ml-auto min-w-0 truncate pl-2 text-xs text-fg-subtle">{summary}</span>
			{/if}
		</button>
		<!-- The add button stays on a folded row, so adding the first entry stays one click. -->
		<div class="flex items-center gap-2" data-row-actions>
			{#if shown}{@render action?.()}{/if}
			{@render disclosure()}
		</div>

		{#if shown}
			<!-- Unfolds and folds in place (docs/dev/05 §5.11); the line above it never moves. -->
			<div class="col-span-full pb-3 pl-5" transition:reveal>{@render body()}</div>
		{/if}
	</section>
{:else}
	<!-- `tabindex="-1"` so the jump bar can hand it the cursor; the check cannot read that it is never 0 or above. -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<section
		{id}
		bind:this={card}
		tabindex={id ? -1 : undefined}
		aria-labelledby={id && title ? `${id}-title` : undefined}
		data-empty-line={line || undefined}
		class="scroll-mt-4 rounded-app bg-card shadow-card {line ? 'py-2 pr-2 pl-4' : 'p-4'}"
	>
		<!-- On one line the sentence is cut first; the actions drop below only when the title leaves them no room. -->
		<header class="flex flex-wrap items-center gap-x-2 gap-y-1 {line ? '' : 'mb-3'}">
			{#if title}
				<h2 id={id ? `${id}-title` : undefined} class="shrink-0 text-sm font-semibold text-fg">
					{title}
				</h2>
				{#if count !== undefined && !line}<span class="text-sm text-fg-subtle">{count}</span>{/if}
			{/if}
			{#if line}
				<p class="min-w-0 flex-1 truncate pl-1 text-sm text-fg-subtle">{empty}</p>
			{:else}
				<span class="flex-1"></span>
			{/if}
			<!-- Actions wrap on the right; the wider touch gap keeps an icon button’s square off the ⋯’s. -->
			<div
				class="flex min-w-0 flex-wrap items-center justify-end gap-2 max-sm:justify-start pointer-coarse:gap-3.5 {line
					? 'ml-auto'
					: ''}"
			>
				{@render action?.()}
				{@render disclosure()}
				{@render menu?.()}
			</div>
		</header>

		{#if !line}{@render body()}{/if}
		{@render footer?.()}
	</section>
{/if}
