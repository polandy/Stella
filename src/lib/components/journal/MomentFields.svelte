<!--
  @component
  The one form of a moment on the journal page, new or edited (docs/dev/02 §2.20): day and title on a
  line, the text, its photos, then a bar with the photo button, the audience, Cancel and Save. The bar
  sticks to the foot of the page while the text is in view and stays below day and title, whose line
  is outside the box it sticks in. The caller owns the `<form>` and what is saved.
-->
<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import ComposerPhotos from '#lib/components/stream/ComposerPhotos.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import MentionTextarea from '#lib/components/ui/MentionTextarea.svelte';
	import WhichNamesake from '#lib/components/ui/WhichNamesake.svelte';
	import { FIELD } from '#lib/components/ui/field.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';

	type TextProps = ComponentProps<typeof MentionTextarea>;

	interface Props {
		title: string;
		body: string;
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
</script>

{@render about?.()}
<div class="flex items-center gap-3">
	{@render day()}
	<input
		name="title"
		bind:value={title}
		placeholder={t('journal.titleOptional')}
		aria-label={t('journal.titleOptional')}
		class="{FIELD} min-w-0 flex-1 px-3 py-2"
	/>
</div>
<div class="flex min-w-0 flex-col gap-3">
	<div>
		<MentionTextarea
			bind:this={text}
			name="body"
			label={t('journal.entry')}
			rows={5}
			required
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
			class="{FIELD} w-full px-3 py-2"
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
		data-toasts-above
		data-testid="moment-bar"
		class="@container sticky bottom-0 z-10 -mx-1 border-t border-border-subtle bg-card px-1 py-2 after:absolute after:inset-x-0 after:top-full after:h-1 after:bg-card md:after:hidden"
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
			<div class="flex items-center gap-2">
				<ComposerPhotos count={0} {immichLibrary} disabled={saving} {onfiles} {onimmich} />
				{@render audience()}
			</div>
			<div class="flex items-center justify-end gap-2">
				<Button variant="ghost" type="button" disabled={saving} onclick={oncancel}>
					{t('common.cancel')}
				</Button>
				<Button variant={isPrimary ? 'primary' : 'secondary'} disabled={saving || unclear}>
					<!-- Both labels in one place: the button keeps the wider one's width. -->
					<span class="grid justify-items-center">
						<span class="[grid-area:1/1] {saving ? 'invisible' : ''}">{saveLabel}</span>
						<span class="[grid-area:1/1] {saving ? '' : 'invisible'}">{t('common.saving')}</span>
					</span>
				</Button>
			</div>
		</div>
	</div>
</div>
