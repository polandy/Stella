<script lang="ts">
	import Icon from '#lib/components/ui/Icon.svelte';
	import { useI18n } from '#lib/i18n/context.svelte.js';

	// The one quiet line under a person's ideas (docs/dev/02 §2.25.17): never a badge, never on Home.
	interface Props {
		count: number;
		occasion: 'birthday' | 'christmas';
		onPick: () => void;
	}
	let { count, occasion, onPick }: Props = $props();

	const t = useI18n().t;
</script>

<p
	class="mt-2 flex flex-wrap items-center gap-x-1.5 text-sm text-fg-muted"
	data-testid="stock-line"
>
	<Icon name="stored" size={14} />
	{t('gifts.stock.pick.line', { count })}
	<span class="whitespace-nowrap">
		<span aria-hidden="true">·</span>
		<button
			type="button"
			class="font-medium text-primary underline-offset-2 hover:underline pointer-coarse:min-h-11"
			onclick={onPick}
		>
			{t(
				occasion === 'birthday' ? 'gifts.stock.pick.forBirthday' : 'gifts.stock.pick.forChristmas'
			)}
		</button>
	</span>
</p>
