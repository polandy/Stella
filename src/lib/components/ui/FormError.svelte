<script lang="ts">
	// An alert (WCAG 4.1.3, 3.3.1) with an `id` for `aria-describedby`; `banner` writes `--fg` on `--danger-soft` for AA (docs/dev/05 §5.6); renders nothing without a message.
	interface Props {
		message: string | null | undefined;
		/** Referenced from the field's `aria-describedby`; omit where no single field is at fault. */
		id?: string;
		variant?: 'banner' | 'inline';
		/** `xs` for a line under a small control, such as a photo button. */
		size?: 'sm' | 'xs';
		class?: string;
		/** Anything else lands on the paragraph, e.g. a `data-testid`. */
		[attribute: string]: unknown;
	}
	let {
		message,
		id,
		variant = 'banner',
		size = 'sm',
		class: className = '',
		...rest
	}: Props = $props();
</script>

{#if message}
	<p
		{id}
		role="alert"
		{...rest}
		class="{size === 'xs' ? 'text-xs' : 'text-sm'} {variant === 'banner'
			? 'rounded-control border-l-4 border-danger bg-danger-soft px-3 py-2 text-fg'
			: 'text-danger'} {className}"
	>
		{message}
	</p>
{/if}
