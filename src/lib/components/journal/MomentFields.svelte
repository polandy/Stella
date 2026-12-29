<!--
  @component
  The one form of a moment on the journal page, new or edited (docs/dev/02 §2.20): day and title on a
  line, the text, its photos, then a bar with the photo button, the audience, Cancel and Save. The bar
  sticks to the foot of the page while the text is in view and stays below day and title, whose line
  is outside the box it sticks in. With `isFull` the same fields fill the window (*Focus*): Leave and
  Save on top, the text in a reading column, the bar at the foot without Cancel and Save. The caller
  owns the `<form>`, the `FocusDialog` around it and what is saved.
-->
<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import MentionTextarea from '#lib/components/ui/MentionTextarea.svelte';
	import WhichNamesake from '#lib/components/ui/WhichNamesake.svelte';
	import { FIELD } from '#lib/components/ui/field.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import PhotoPick from './PhotoPick.svelte';

	type TextProps = ComponentProps<typeof MentionTextarea>;

	interface Props {
		title: string;
		body: string;
		/** Bindable: *Focus*, the form over the full window. */
		isFull: boolean;
		candidates: TextProps['candidates'];
		tags: NonNullable<TextProps['tags']>;
		names?: Record<string, string>;
		/** The moment's audience, which narrows whom the `@` list offers (docs/dev/02 §2.20.1). */
		visibility: 'shared' | 'private';
		/** The people the moment is about, where they can be changed. */
		about?: Snippet;
		/** The day: a choice on a new moment, words on an edited one. */
		day: Snippet;
		photos: Snippet;
		/** Who sees it: a switch on a new moment, words on an edited one. */
		audience: Snippet;
		/** The line under the hint, its place kept while it does not show. */
		sameDay?: { shown: boolean; text: string };
		/** Why the last save did not go through. */
		error: string | null | undefined;
		/** On its way: title and text hold still, as what is typed then would go with the form. */
		saving: boolean;
		saveLabel: string;
		/** One filled button per view: false while another form was opened last (docs/dev/05 §5.1). */
		isPrimary: boolean;
		immichLibrary: boolean;
		onfiles: (files: File[]) => void;
		onimmich: () => void;
		oncancel: () => void;
	}
	let {
		title = $bindable(),
		body = $bindable(),
		isFull = $bindable(),
		candidates,
		tags,
		names = {},
		visibility,
		about,
		day,
		photos,
		audience,
		sameDay,
		error,
		saving,
		saveLabel,
		isPrimary,
		immichLibrary,
		onfiles,
		onimmich,
		oncancel
	}: Props = $props();

	const t = useI18n().t;

	// A typed @Thomas that could be several people keeps saving off until one is picked.
	let unclear = $state(false);
	let questions = $state<NonNullable<TextProps['questions']>>([]);
	let bar: HTMLElement | undefined = $state();
	let text: ReturnType<typeof MentionTextarea> | undefined = $state();

	/** The cursor in the text, after what is written. */
	export const focusText = () => text?.focusEnd();
	/** The cursor back in the text where it was. */
	export const resumeText = () => text?.resume();
	export const keepTextInView = () => text?.keepInView();

	const SIGN =
		'tap-target grid size-8 place-items-center rounded-full text-fg-muted transition-colors hover:bg-card-hover hover:text-fg';
	// The cursor marks the field, not a ring (docs/dev/05 §5.9); `!`, as the ring in `app.css` is in no layer.
	const PAGE_TEXT =
		'w-full bg-transparent text-[1.1875rem] leading-[1.6] text-fg outline-none! placeholder:text-fg-subtle';
</script>

{#snippet save()}
	<Button variant={isPrimary || isFull ? 'primary' : 'secondary'} disabled={saving || unclear}>
		<!-- Both labels in one place: the button keeps the wider one's width. -->
		<span class="grid justify-items-center">
			<span class="[grid-area:1/1] {saving ? 'invisible' : ''}">{saveLabel}</span>
			<span class="[grid-area:1/1] {saving ? '' : 'invisible'}">{t('common.saving')}</span>
		</span>
	</Button>
{/snippet}
{#snippet sign(typed: '@' | '#', icon: 'mention' | 'hashtag', label: string)}
	<!-- The press leaves the cursor in the text, so a phone's keyboard stays up. -->
	<button
		type="button"
		class={SIGN}
		aria-label={label}
		title={label}
		onmousedown={(event) => event.preventDefault()}
		onclick={() => text?.typeSign(typed)}
	>
		<Icon name={icon} size={17} />
	</button>
{/snippet}

<!-- Boxes around the fields only where they are laid out for the window: no field is ever drawn anew. -->
<div class={isFull ? 'flex h-full flex-col' : 'contents'}>
	{#if isFull}
		<div
			class="flex shrink-0 items-center justify-between gap-2 px-3 py-2 md:px-6 md:py-3"
			data-testid="focus-top"
		>
			<Button
				variant="ghost"
				type="button"
				icon="exitFullscreen"
				label={t('journal.focus.leaveLabel')}
				title="{t('journal.focus.leaveLabel')} (Esc)"
				onclick={() => (isFull = false)}
			>
				{t('journal.focus.leave')}
			</Button>
			{@render save()}
		</div>
	{/if}
	<div class={isFull ? 'min-h-0 flex-1 overflow-y-auto overscroll-contain px-4' : 'contents'}>
		<div
			class={isFull
				? 'mx-auto flex min-h-full w-full max-w-[36rem] flex-col gap-4 pt-2'
				: 'contents'}
		>
			{@render about?.()}
			<div class="flex items-center gap-3">
				{@render day()}
				<input
					name="title"
					bind:value={title}
					readonly={saving}
					placeholder={t('journal.titleOptional')}
					aria-label={t('journal.titleOptional')}
					class="{FIELD} min-w-0 flex-1 px-3 py-2"
				/>
			</div>
			<div class="flex min-w-0 flex-col gap-3 {isFull ? 'flex-1' : ''}">
				<div>
					{#if !isFull}
						<div class="mb-1 flex justify-end">
							<Button
								variant="ghost"
								size="sm"
								type="button"
								icon="enterFullscreen"
								aria-keyshortcuts="Control+Shift+Enter Meta+Shift+Enter"
								title="{t('journal.focus.open')} (⌘/Ctrl + Shift + Enter)"
								onclick={() => (isFull = true)}
							>
								{t('journal.focus.open')}
							</Button>
						</div>
					{/if}
					<MentionTextarea
						bind:this={text}
						name="body"
						label={t('journal.entry')}
						rows={5}
						required
						readonly={saving}
						bind:value={body}
						bind:unclear
						bind:questions
						asksBelow={false}
						{names}
						{candidates}
						{tags}
						{visibility}
						{bar}
						placeholder={t('journal.bodyPlaceholder')}
						hint={t('journal.bodyHint')}
						class={isFull ? PAGE_TEXT : `${FIELD} w-full px-3 py-2`}
					/>
					{#if sameDay}
						<p
							class="mt-1 text-xs text-fg-muted {sameDay.shown ? '' : 'invisible'}"
							data-testid="same-day"
						>
							{sameDay.text}
						</p>
					{/if}
				</div>
				{@render photos()}
				<!-- Wider than the field by its focus ring; on a phone it also fills the few pixels down to the tab bar. -->
				<div
					bind:this={bar}
					data-toasts-above={isFull ? undefined : ''}
					data-testid="moment-bar"
					class="@container sticky bottom-0 z-10 -mx-1 border-t border-border-subtle bg-card px-1 py-2 {isFull
						? 'mt-auto'
						: 'after:absolute after:inset-x-0 after:top-full after:h-1 after:bg-card md:after:hidden'}"
				>
					<!-- In the bar, so neither a refusal nor a question is out of view under a long text. -->
					{#if error || questions.length}
						<div class="mb-2 flex max-h-[40dvh] flex-col gap-2 overflow-y-auto">
							<FormError message={error} />
							{#if questions.length}<WhichNamesake unclear={questions} />{/if}
						</div>
					{/if}
					<!-- Two rows by width, not by wrapping: no label's length moves a button. -->
					<div class="flex flex-col gap-2 @md:flex-row @md:items-center @md:justify-between">
						<div class="flex items-center gap-2 {isFull ? 'pointer-coarse:gap-3' : ''}">
							<PhotoPick {immichLibrary} disabled={saving} {onfiles} {onimmich} />
							{#if isFull}
								{@render sign('@', 'mention', t('journal.focus.mention'))}
								{@render sign('#', 'hashtag', t('journal.focus.tag'))}
							{/if}
							{@render audience()}
						</div>
						{#if !isFull}
							<div class="flex items-center justify-end gap-2">
								<Button variant="ghost" type="button" disabled={saving} onclick={oncancel}>
									{t('common.cancel')}
								</Button>
								{@render save()}
							</div>
						{/if}
					</div>
				</div>
			</div>
		</div>
	</div>
</div>
