<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import {
		PENCIL_AT_VALUE_END,
		PENCIL_IN_ROW,
		VALUE_WITH_PENCIL
	} from '#lib/components/ui/edit-pencil.js';
	import type { IconName } from '#lib/components/ui/icons.js';
	import type { Snippet } from 'svelte';

	// One fact of the identity card: an editable one is a button the size of the cell (its ::after spans it).
	let {
		label,
		icon,
		name,
		value,
		edit,
		links,
		pencilInValue = false
	}: {
		label: string;
		icon: IconName;
		name: string;
		value: Snippet<[Snippet?]>;
		edit?: { what: string; open: () => void; key: string };
		links?: Snippet;
		/** The value lays the pencil into its own last line and is handed it to render. */
		pencilInValue?: boolean;
	} = $props();
</script>

{#snippet pencil()}
	<Icon name="rename" size={12} class={PENCIL_IN_ROW} />
{/snippet}

<div
	class="relative -mx-1.5 flex min-w-0 flex-col gap-0.5 rounded-control px-1.5 py-0.5 has-[button:hover]:bg-card-hover"
	data-fact={name}
>
	<dt class="flex items-center gap-1.5 text-xs text-fg-subtle">
		<Icon name={icon} size={12} />{label}
	</dt>
	<dd class="min-w-0 text-sm wrap-break-word text-fg">
		{#if edit}
			<!-- Text flow, not flex: the pencil follows the value's last word and never wraps alone (docs/dev/05 §5.7, edit-pencil.ts). -->
			<button
				type="button"
				class="block max-w-full text-left after:absolute after:inset-0 after:rounded-control"
				title={edit.what}
				data-edit={edit.key}
				onclick={edit.open}
			>
				<span class="sr-only">{edit.what}: </span>{#if pencilInValue}{@render value(
						pencil
					)}{:else}<span class={VALUE_WITH_PENCIL}>
						<Icon name="rename" size={12} class={PENCIL_AT_VALUE_END} />{@render value()}
					</span>{/if}
			</button>
		{:else}
			{@render value()}
		{/if}
		{#if links}
			<!-- Links outside the button, which would never reach them, and positioned so a tap lands on them, not the overlay. -->
			<div class="relative w-fit max-w-full">{@render links()}</div>
		{/if}
	</dd>
</div>
