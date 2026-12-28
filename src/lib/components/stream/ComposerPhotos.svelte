<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import PhotoSourceMenu from '#lib/components/immich/PhotoSourceMenu.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';

	// An icon button with a count badge (docs/dev/05 §5.7); with Immich it opens a menu offering *From Immich* (docs/dev/02 §2.24.9).

	interface Props {
		count: number;
		immichLibrary: boolean;
		/** While a save is on its way: what is picked then would be dropped with the sent moment. */
		disabled?: boolean;
		onfiles: (files: File[]) => void;
		onimmich: () => void;
	}
	let { count, immichLibrary, disabled = false, onfiles, onimmich }: Props = $props();

	const t = useTranslate();
</script>

<!-- `sr-only`, not `hidden`: a hidden input leaves the tab order, and the photo button with it (WCAG 2.1.1). -->
{#snippet photoBadge()}
	<Icon name="photo" size={17} />
	{#if count}<span
			class="absolute -top-0.5 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-xs font-bold text-primary-fg tabular-nums"
			aria-hidden="true"
			data-testid="photo-count"
		>
			{count}
		</span>{/if}
{/snippet}
{#if immichLibrary && !disabled}
	<PhotoSourceMenu
		label={t('composer.addPhotos')}
		trigger={photoBadge}
		look="icon"
		{onfiles}
		{onimmich}
	/>
{:else}
	<label
		title={t('composer.addPhotos')}
		class="relative grid size-8 cursor-pointer place-items-center rounded-full text-fg-muted transition-colors hover:bg-card-hover hover:text-fg has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus-ring has-disabled:cursor-not-allowed has-disabled:opacity-50"
	>
		{@render photoBadge()}
		<input
			type="file"
			accept="image/*"
			multiple
			{disabled}
			aria-label={t('composer.addPhotos')}
			onchange={(e) => {
				const input = e.currentTarget as HTMLInputElement;
				onfiles(Array.from(input.files ?? []));
				input.value = '';
			}}
			class="sr-only"
		/>
	</label>
{/if}
