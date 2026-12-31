<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';
	import type { IconName } from './icons';

	// The button family (docs/dev/05 §5.7): at most one `primary` per view; renders an `<a>` when `href` is set; 44 px on touch (§5.9).
	type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

	interface Props {
		variant?: Variant;
		size?: 'sm' | 'md' | 'adaptive';
		icon?: IconName;
		/** Renders as a link to this URL instead of a button. */
		href?: string;
		/** Accessible name — required when the button shows an icon and no text. */
		label?: string;
		/** Override the icon size; defaults to 14 for `sm`, 16 otherwise. */
		iconSize?: number;
		disabled?: boolean;
		class?: string;
		children?: Snippet;
		[key: string]: unknown;
	}

	let {
		variant = 'secondary',
		size = 'md',
		icon,
		href,
		label,
		iconSize,
		disabled = false,
		class: className = '',
		children,
		...rest
	}: Props = $props();

	const iconOnly = $derived(icon !== undefined && children === undefined);
	const drawnIconSize = $derived(iconSize ?? (size === 'sm' ? 14 : 16));
</script>

{#snippet content()}
	{#if icon}<Icon name={icon} size={drawnIconSize} />{/if}
	{@render children?.()}
{/snippet}

{#if href}
	<a
		{href}
		aria-label={label}
		class="btn {variant} {size} {className}"
		class:icon-only={iconOnly}
		class:tap-target={iconOnly || variant === 'ghost'}
		{...rest}
	>
		{@render content()}
	</a>
{:else}
	<button
		{disabled}
		aria-label={label}
		class="btn {variant} {size} {className}"
		class:icon-only={iconOnly}
		class:tap-target={iconOnly || variant === 'ghost'}
		{...rest}
	>
		{@render content()}
	</button>
{/if}

<style>
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.375rem;
		border: 1px solid transparent;
		border-radius: var(--radius-control);
		font-weight: 600;
		line-height: 1.25rem;
		white-space: nowrap;
		text-decoration: none;
		cursor: pointer;
		transition:
			background-color 0.12s ease,
			border-color 0.12s ease,
			color 0.12s ease;
	}

	.sm {
		padding: 0.3125rem 0.625rem;
		font-size: 0.8125rem;
	}
	.md,
	.adaptive {
		padding: 0.4375rem 0.875rem;
		font-size: 0.875rem;
	}
	@media (width < 40rem) {
		.adaptive {
			padding: 0.3125rem 0.625rem;
			font-size: 0.8125rem;
		}
	}
	.sm.icon-only {
		padding: 0.375rem;
	}
	.md.icon-only {
		padding: 0.5rem;
	}

	.primary {
		background: var(--primary);
		color: var(--primary-fg);
	}
	.primary:hover:not(:disabled) {
		background: color-mix(in srgb, var(--primary) 88%, var(--fg));
	}

	.secondary {
		background: var(--card);
		border-color: var(--border);
		color: var(--fg);
		box-shadow: var(--shadow-card);
	}
	.secondary:hover:not(:disabled) {
		background: var(--card-hover);
	}

	.ghost {
		background: transparent;
		color: var(--fg-muted);
		font-weight: 500;
	}
	.ghost:hover:not(:disabled) {
		background: var(--bg-sunken);
		color: var(--fg);
	}

	.danger {
		background: transparent;
		color: var(--fg-subtle);
	}
	.danger:hover:not(:disabled) {
		background: color-mix(in srgb, var(--danger) 12%, transparent);
		color: var(--danger);
	}

	@media (pointer: coarse) {
		.primary,
		.secondary {
			min-height: 2.75rem;
		}
		.primary.icon-only,
		.secondary.icon-only {
			min-width: 2.75rem;
		}
	}

	.btn:disabled {
		cursor: default;
		opacity: 0.45;
	}
</style>
