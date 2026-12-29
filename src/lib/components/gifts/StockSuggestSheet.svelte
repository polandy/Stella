<script lang="ts">
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { agesLabel, comingUpLabel, stockOccasionLabel } from '#lib/gifts/labels.js';
	import type { StockOccasion } from '#lib/gifts/stock-assign.js';
	import { nearPeople, type PickableItem } from '#lib/gifts/stock-pick.js';
	import type { StockSuggestion } from '#lib/gifts/stock-suggest.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import type { SelectablePerson } from '#lib/people/select.js';
	import StockSuggestions, { type SuggestionRow } from './StockSuggestions.svelte';

	// *Who could this suit?* on a stock item (docs/dev/02 §2.28.18): the shortlist at once, the assistant's suggestions under it; both only open *Assign…*.
	interface Props {
		item: Pick<PickableItem, 'id' | 'title' | 'free' | 'ageFrom' | 'ageTo' | 'pieces'>;
		people: SelectablePerson[];
		selfContactId: string | null;
		departed: readonly string[];
		today: string;
		online: boolean;
		onAssign: (preset: { contactId: string; occasion: StockOccasion }) => void;
		onClose: () => void;
	}
	let { item, people, selfContactId, departed, today, online, onAssign, onClose }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const uid = $props.id();
	let dialog = $state<HTMLDialogElement>();

	const near = $derived(nearPeople(item, people, { selfContactId, departed }, today));
	const facts = $derived(
		[item.title, t('gifts.stock.free', { count: item.free }), agesLabel(i18n, item)]
			.filter(Boolean)
			.join(' · ')
	);

	function rowOf(card: StockSuggestion): SuggestionRow | null {
		const person = people.find((one) => one.id === card.contactId);
		return person
			? {
					title: person.displayName,
					beside: stockOccasionLabel(i18n, card),
					personId: person.id,
					photoId: person.avatarPhotoId
				}
			: null;
	}
</script>

<dialog
	bind:this={dialog}
	{@attach (sheet) => sheet.showModal()}
	aria-labelledby="{uid}-title"
	onclose={onClose}
	onclick={(event) => event.target === event.currentTarget && dialog?.close()}
	class="mx-auto mt-auto mb-0 h-[min(88vh,720px)] w-full max-w-lg rounded-t-app border border-border bg-card p-0 text-fg shadow-pop backdrop:bg-bg-sunken/70 backdrop:backdrop-blur-sm md:m-auto md:h-[min(88vh,700px)] md:rounded-app"
	data-testid="stock-suggest-sheet"
>
	<div class="flex h-full flex-col">
		<header class="flex items-start gap-1 px-4 pt-4">
			<div class="min-w-0 flex-1">
				<h2 id="{uid}-title" class="text-lg font-semibold">{t('gifts.stock.suggest.open')}</h2>
				<p class="text-sm break-words text-fg-muted">{facts}</p>
			</div>
			<Button
				variant="ghost"
				size="sm"
				type="button"
				icon="remove"
				label={t('common.close')}
				onclick={() => dialog?.close()}
			/>
		</header>

		<div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-3 pb-3">
			<div>
				<h3 class="mb-1.5 text-xs text-fg-subtle" id="{uid}-near">
					{t('gifts.stock.assign.comingUp')}
				</h3>
				{#if near.length > 0}
					<ul
						class="divide-y divide-border-subtle rounded-app border border-border-subtle"
						aria-labelledby="{uid}-near"
						data-testid="stock-suggest-near"
					>
						{#each near as one (one.person.id)}
							<li class="flex min-w-0 items-center gap-2.5 px-3 py-2">
								<Avatar
									id={one.person.id}
									name={one.person.displayName}
									avatarPhotoId={one.person.avatarPhotoId}
									size={28}
								/>
								<span class="min-w-0 flex-1">
									<span class="block truncate text-sm font-medium">{one.person.displayName}</span>
									<span class="block text-xs text-fg-subtle">{comingUpLabel(i18n, one)}</span>
								</span>
								<Button
									size="sm"
									type="button"
									onclick={() => onAssign({ contactId: one.person.id, occasion: one.occasion })}
								>
									{t('gifts.stock.assign.open')}
								</Button>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="text-sm text-fg-muted">{t('gifts.stock.suggest.nobodyNear')}</p>
				{/if}
			</div>
			<StockSuggestions
				about={{ stockItemId: item.id }}
				{online}
				askNow
				{rowOf}
				onAssign={({ contactId, occasion }) => onAssign({ contactId, occasion })}
			/>
		</div>

		<footer class="border-t border-border-subtle px-4 py-3 text-sm text-fg-muted">
			{t('gifts.stock.suggest.onlySuggestions')}
		</footer>
	</div>
</dialog>
