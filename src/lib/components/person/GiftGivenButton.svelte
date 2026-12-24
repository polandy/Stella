<script lang="ts">
	import { enhance } from '#lib/forms/enhance.js';
	import { invalidateAll } from '$app/navigation';
	import Button from '#lib/components/ui/Button.svelte';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { heldAnswer } from '#lib/undo/held-answer.js';
	import { removalKey } from '#lib/undo/keys.js';

	// *Given* with one tap (docs/dev/02 §2.25.9): given today for Christmas, held one undo window (§2.23); *Change day* takes it back and asks.
	interface Props {
		gift: { id: string; title: string };
		contactId: string;
		/** The day it is given on: the writer's today. */
		today: string;
		/** The row is away (held or on its way), or back. */
		onAway: (away: boolean) => void;
		/** *Change day* in the toast: true once the give form is open; false where it cannot be, and the answer stays held. */
		onChangeDay: () => boolean;
	}
	let { gift, contactId, today, onAway, onChangeDay }: Props = $props();

	const t = useI18n().t;
	const removals = useRemovals();
	const key = $derived(removalKey('gift', gift.id));
	const held = $derived(
		heldAnswer(
			{ holder: removals, fetch: (url, init) => window.fetch(url, init) },
			{
				key,
				label: t('gifts.givenToday.title', { title: gift.title }),
				offer: {
					label: t('gifts.changeDay'),
					accept: () => {
						if (onChangeDay()) removals.undo(key);
					}
				},
				onSending: () => onAway(true),
				onCommitted: () => void invalidateAll().then(() => onAway(false)),
				onFailed: () => onAway(false)
			}
		)
	);
</script>

<form method="POST" action="?/markGiftGiven" use:enhance={held} class="contents">
	<input type="hidden" name="giftId" value={gift.id} />
	<input type="hidden" name="contactId" value={contactId} />
	<input type="hidden" name="givenOn" value={today} />
	<input type="hidden" name="occasionChoice" value="christmas" />
	<Button variant="secondary" size="sm" icon="gift" data-testid="gift-given">
		{t('gifts.given')}
	</Button>
</form>
