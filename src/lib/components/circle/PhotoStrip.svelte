<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import { viewUrl } from '#lib/media/urls.js';

	// A circle photo as a wide strip (docs/dev/02 §2.4.2), filled from the centre with no cropping step; the badge says how many the lightbox walks.
	let {
		photoId,
		count,
		label,
		size,
		onopen
	}: {
		photoId: string;
		/** How many photos the lightbox walks from here. */
		count: number;
		/** The button's accessible name. */
		label: string;
		/** The cover is a little taller than a role's banner. */
		size: 'cover' | 'banner';
		onopen: (opener: HTMLElement) => void;
	} = $props();

	const height = $derived(size === 'cover' ? 'md:h-48' : 'md:h-36');
</script>

<button
	type="button"
	onclick={(event) => onopen(event.currentTarget)}
	aria-label={label}
	class="relative block aspect-[3/1] w-full overflow-hidden rounded-app bg-bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:aspect-auto {height}"
	data-testid="circle-{size}"
>
	<img src={viewUrl(photoId)} alt="" class="size-full object-cover object-center" />
	{#if count > 1}
		<span
			class="pointer-events-none absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-scrim/60 px-2 py-0.5 text-[11px] font-semibold text-scrim-fg"
			aria-hidden="true"
		>
			<Icon name="photo" size={12} />{count}
		</span>
	{/if}
</button>
