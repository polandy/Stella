<script lang="ts">
	import { enhance } from '#lib/forms/enhance.js';
	import Button from '#lib/components/ui/Button.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { reveal } from '#lib/motion/motion.svelte.js';
	import type { SubmitFunction } from '$app/forms';
	import GiftGiverField from './GiftGiverField.svelte';
	import type { GiverChoices } from './types';

	// *Für jemand anderen…* (docs/dev/02 §2.25.9, D22): a bought gift goes to another person, still bought.
	interface Props {
		gift: { id: string; title: string };
		/** The person's links and the household come first, as for a giver; the search finds anyone else. */
		givers: GiverChoices;
		error: string | null;
		submit: SubmitFunction;
		onCancel: () => void;
	}
	let { gift, givers, error, submit, onCancel }: Props = $props();

	const t = useI18n().t;
	let to = $state('');
</script>

<form
	method="POST"
	action="?/moveGift"
	use:enhance={submit}
	transition:reveal
	class="mt-3 flex flex-col gap-3 rounded-control bg-bg-sunken p-3"
	data-testid="gift-move"
>
	<h3 class="text-sm font-semibold text-fg">{t('gifts.move.title', { title: gift.title })}</h3>
	<input type="hidden" name="giftId" value={gift.id} />
	<GiftGiverField
		bind:value={to}
		name="to"
		label={t('gifts.move.who')}
		ties={givers.ties}
		household={givers.household}
		people={givers.people}
		recipientId={givers.recipientId}
		withHousehold={false}
		required
	/>
	<p class="text-xs text-fg-muted">{t('gifts.move.hint')}</p>
	<FormError message={error} variant="inline" />
	<div class="flex justify-end gap-2">
		<Button variant="ghost" size="sm" type="button" onclick={onCancel}>
			{t('common.cancel')}
		</Button>
		<Button variant="primary" size="sm" disabled={to === ''}>{t('gifts.move.save')}</Button>
	</div>
</form>
