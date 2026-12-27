<script lang="ts">
	import PhotoSourceMenu from '#lib/components/immich/PhotoSourceMenu.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { useTranslate } from '#lib/i18n/context.svelte.js';

	// The moment form's photo button, looking as the composer's on Home (docs/dev/05 §5.7); with Immich it opens a menu (docs/dev/02 §2.24.9).
	interface Props {
		immichLibrary: boolean;
		/** While a save is on its way: what is picked then would not be part of it. */
		disabled: boolean;
		onfiles: (files: File[]) => void;
		onimmich: () => void;
	}
	let { immichLibrary, disabled, onfiles, onimmich }: Props = $props();

	const t = useTranslate();
	const label = $derived(t('composer.addPhotos'));

	function onchange(event: Event & { currentTarget: HTMLInputElement }) {
		const input = event.currentTarget;
		onfiles(Array.from(input.files ?? []));
		// So a picture taken off again can be picked again.
		input.value = '';
	}
</script>

{#snippet icon()}<Icon name="photo" size={17} />{/snippet}
{#if immichLibrary && !disabled}
	<PhotoSourceMenu {label} trigger={icon} look="icon" {onfiles} {onimmich} />
{:else}
	<!-- `sr-only`, not `hidden`, so the picker stays in the tab order (WCAG 2.1.1). -->
	<label
		title={label}
		class="grid size-8 cursor-pointer place-items-center rounded-full text-fg-muted transition-colors hover:bg-card-hover hover:text-fg has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus-ring has-disabled:cursor-not-allowed has-disabled:opacity-50"
	>
		{@render icon()}
		<input
			type="file"
			accept="image/*"
			multiple
			{disabled}
			aria-label={label}
			{onchange}
			class="sr-only"
		/>
	</label>
{/if}
