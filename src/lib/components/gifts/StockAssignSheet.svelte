<script lang="ts">
	import { tick } from 'svelte';
	import GiftGiversField from '#lib/components/person/GiftGiversField.svelte';
	import PersonSearchSelect from '#lib/components/people/PersonSearchSelect.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import { syncModal } from '#lib/components/ui/modal.js';
	import { dayLabel } from '#lib/dates/labels.js';
	import { enhance } from '#lib/forms/enhance.js';
	import type { GiverSuggestion } from '#lib/gifts/giver-suggestions.js';
	import {
		holdersOf,
		STOCK_OCCASIONS,
		stockWhen,
		stockWhenOf,
		withoutOccasion,
		type StockOccasion
	} from '#lib/gifts/stock-assign.js';
	import { nearPeople, occasionOnTick, type NearPerson } from '#lib/gifts/stock-pick.js';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import type { SelectablePerson } from '#lib/people/select.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { savedEnhance } from '#lib/undo/saved.js';
	import type { GiftState } from '#lib/gifts/gifts.js';

	// *Assign…* on a stock item (docs/dev/02 §2.25.17): whom, for which occasion, who gives; each person picked gets a gift of their own. Online only, as someone may take the last piece meanwhile.
	interface Props {
		open: boolean;
		item: {
			id: string;
			title: string;
			count: number;
			free: number;
			storedAt: string | null;
			ageFrom: number | null;
			ageTo: number | null;
			pieces: readonly { contactId: string; contactName: string; state: GiftState }[];
		} | null;
		/** Everyone the search may find. */
		people: SelectablePerson[];
		/** The household's own givers, for *Who gives?*. */
		household: readonly GiverSuggestion[];
		selfContactId: string | null;
		today: string;
		error: string | null;
		/** Opened from a person's card: they are picked already, for that occasion. */
		preset?: { contactId: string; occasion: StockOccasion } | null;
		/** Who died, for the coming-up list to leave out. */
		departed?: readonly string[];
		onAssigned?: () => void;
	}
	let {
		open = $bindable(),
		item,
		people,
		household,
		selfContactId,
		today,
		error,
		preset = null,
		departed = [],
		onAssigned
	}: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const removals = useRemovals();
	const uid = $props.id();
	const titleId = `${uid}-assign-title`;
	let dialog = $state<HTMLDialogElement>();

	let chosen = $state<string[]>([]);
	let occasion = $state<StockOccasion>('birthday');
	let givers = $state<string[]>([]);
	/** Whether the member chose the occasion themselves; until then the first pick sets it. */
	let occasionChosen = $state(false);

	$effect(() => {
		syncModal(dialog, open, () => {
			chosen = preset ? [preset.contactId] : [];
			occasion = preset?.occasion ?? 'birthday';
			occasionChosen = preset !== null;
			givers = [];
		});
	});

	const close = () => (open = false);
	const listOf = (names: string[]) =>
		new Intl.ListFormat(i18n.intlLocale, { type: 'conjunction' }).format(names);

	/** Who holds an open piece already: a second is a slip, so they are not offered. */
	const holders = $derived(item ? holdersOf(item.pieces) : []);
	const holderNames = $derived(
		item
			? holders.map((id) => item.pieces.find((piece) => piece.contactId === id)!.contactName)
			: []
	);
	const offered = $derived(people.filter((person) => !holders.includes(person.id)));
	const picked = $derived(
		chosen.flatMap((id) => offered.filter((person) => person.id === id).slice(0, 1))
	);
	const comingUp = $derived(
		item && !preset ? nearPeople(item, people, { selfContactId, departed }, today) : []
	);

	let scroller = $state<HTMLElement>();

	/** Chips above the list may wrap or unwrap; the ticked row stays under the finger. */
	async function toggle(near: NearPerson<SelectablePerson>, row: HTMLElement) {
		const before = row.getBoundingClientRect().top;
		if (chosen.includes(near.person.id)) chosen = chosen.filter((id) => id !== near.person.id);
		else {
			const sofar = { picked: chosen.length, chosenByHand: occasionChosen };
			occasion = occasionOnTick(occasion, sofar, near.occasion);
			chosen = [...chosen, near.person.id];
		}
		await tick();
		if (scroller) scroller.scrollTop += row.getBoundingClientRect().top - before;
	}

	const occasionLine = (near: NearPerson<SelectablePerson>) =>
		[
			near.occasion === 'birthday'
				? t('gifts.stock.assign.birthdayOn', { day: dayLabel(i18n, near.on) })
				: t('gifts.stock.assign.christmasOn', { day: dayLabel(i18n, near.on) }),
			near.turns === null ? null : t('gifts.stock.assign.turns', { age: near.turns })
		]
			.filter(Boolean)
			.join(' · ');

	const lacking = $derived(withoutOccasion(occasion, picked, today));
	const left = $derived(item ? Math.max(0, item.free - picked.length) : 0);

	/** The chip's words: one person's own day, or the occasion alone for several. */
	function occasionLabel(which: StockOccasion): string {
		if (which === 'now') return t('gifts.stock.assign.now');
		const [only] = picked.length === 1 ? picked : [];
		const day = stockWhenOf(which, only, today)?.on ?? null;
		if (which === 'christmas')
			return t('gifts.stock.assign.christmas', {
				year: (stockWhen('christmas', null, today)?.on ?? today).slice(0, 4)
			});
		return only && day
			? t('gifts.stock.assign.birthdayOn', { day: dayLabel(i18n, day) })
			: t('gifts.stock.assign.birthday');
	}

	const saved = $derived(
		savedEnhance(removals, t('gifts.stock.assign.done', { title: item?.title ?? '' }), () => {
			close();
			onAssigned?.();
		})
	);

	const LABEL = 'mb-1.5 block text-xs font-semibold tracking-wide text-fg-subtle uppercase';
	const CHIP =
		'rounded-full border border-border bg-bg px-3 py-1 text-[0.8125rem] text-fg-muted aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:font-medium aria-pressed:text-primary';
</script>

<dialog
	bind:this={dialog}
	aria-labelledby={titleId}
	onclose={close}
	onclick={(event) => event.target === event.currentTarget && dialog?.close()}
	class="mx-auto mt-auto mb-0 w-full max-w-lg rounded-t-app border border-border bg-card p-0 text-fg shadow-pop backdrop:bg-bg-sunken/70 backdrop:backdrop-blur-sm md:m-auto md:rounded-app"
	data-testid="stock-assign-sheet"
>
	{#if open && item}
		<form
			method="POST"
			action="?/assignStock"
			use:enhance={saved}
			class="flex max-h-[88vh] flex-col"
		>
			<input type="hidden" name="stockItemId" value={item.id} />
			<input type="hidden" name="occasion" value={occasion} />
			<header class="flex items-start gap-1 px-4 pt-4">
				<div class="min-w-0 flex-1">
					<h2 id={titleId} class="text-lg font-semibold break-words">
						{t('gifts.stock.assign.title', { title: item.title })}
					</h2>
					<p class="text-sm text-fg-muted" data-testid="stock-assign-free">
						{[t('gifts.stock.assign.freeOf', { free: item.free, count: item.count }), item.storedAt]
							.filter(Boolean)
							.join(' · ')}
					</p>
				</div>
				<Button
					variant="ghost"
					size="sm"
					type="button"
					icon="remove"
					label={t('common.close')}
					onclick={close}
				/>
			</header>

			<div
				bind:this={scroller}
				class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pt-3 pb-3"
			>
				<FormError message={error} variant="inline" />

				<div>
					<label for="{uid}-for" class={LABEL}>{t('gifts.stock.assign.forWhom')}</label>
					<PersonSearchSelect
						id="{uid}-for"
						people={offered}
						name="for"
						multiple
						bind:selectedIds={chosen}
						max={item.free}
						fullPlaceholder={t('gifts.stock.assign.full')}
						placeholder={t('gifts.stock.assign.search')}
					/>
					{#if holderNames.length > 0}
						<p class="mt-1.5 text-xs text-fg-subtle" data-testid="stock-assign-holders">
							{t('gifts.stock.assign.holders', { names: listOf(holderNames) })}
						</p>
					{/if}
					{#if comingUp.length > 0}
						<p class="mt-2.5 mb-1.5 text-xs text-fg-subtle" id="{uid}-coming">
							{t('gifts.stock.assign.comingUp')}
						</p>
						<ul
							class="divide-y divide-border-subtle rounded-app border border-border-subtle"
							aria-labelledby="{uid}-coming"
							data-testid="stock-assign-coming"
						>
							{#each comingUp as near (near.person.id)}
								{@const on = chosen.includes(near.person.id)}
								<li>
									<label
										class={[
											'flex min-w-0 cursor-pointer items-center gap-2.5 px-3 py-2',
											on && 'bg-primary-soft'
										]}
									>
										<Avatar
											id={near.person.id}
											name={near.person.displayName}
											avatarPhotoId={near.person.avatarPhotoId}
											size={28}
										/>
										<span class="min-w-0 flex-1">
											<span class="block truncate text-sm font-medium">
												{near.person.displayName}
											</span>
											<span class="flex items-center gap-1 text-xs text-fg-subtle">
												{#if near.occasion === 'birthday'}<Icon name="birthday" size={13} />{/if}
												{occasionLine(near)}
											</span>
										</span>
										<input
											type="checkbox"
											class="size-5 shrink-0 accent-primary"
											checked={on}
											disabled={!on && picked.length >= item.free}
											onchange={(event) => toggle(near, event.currentTarget)}
										/>
									</label>
								</li>
							{/each}
						</ul>
					{/if}
				</div>

				<fieldset>
					<legend class={LABEL}>{t('gifts.stock.assign.occasion')}</legend>
					<div class="flex flex-wrap gap-1.5" data-testid="stock-assign-occasions">
						{#each STOCK_OCCASIONS as which (which)}
							<button
								type="button"
								class={CHIP}
								aria-pressed={occasion === which}
								onclick={() => {
									occasion = which;
									occasionChosen = true;
								}}
							>
								{occasionLabel(which)}
							</button>
						{/each}
					</div>
					{#if lacking.length > 0}
						<p
							class="mt-1.5 rounded-control bg-warning-soft px-2 py-1 text-xs text-fg"
							data-testid="stock-assign-no-birthday"
						>
							{t('gifts.stock.assign.noBirthday', {
								names: listOf(lacking.map((person) => person.displayName))
							})}
						</p>
					{:else if occasion === 'birthday' && picked.length > 1}
						<p class="mt-1.5 text-xs text-fg-subtle">{t('gifts.stock.assign.eachBirthday')}</p>
					{/if}
				</fieldset>

				<GiftGiversField
					bind:values={givers}
					label={t('gifts.stock.assign.who')}
					ties={[]}
					{household}
					{people}
					recipientId={picked.length === 1 ? (picked[0]?.id ?? '') : ''}
					{selfContactId}
					optional
				/>
			</div>

			<footer class="flex flex-wrap items-center gap-2 border-t border-border-subtle px-4 py-3">
				<span class="min-w-0 flex-1 text-sm text-fg-muted" data-testid="stock-assign-left">
					{#if picked.length > 0}{t('gifts.stock.assign.left', { left })}{/if}
				</span>
				<Button variant="ghost" type="button" onclick={close}>{t('common.cancel')}</Button>
				<Button
					variant="primary"
					type="submit"
					icon="gift"
					disabled={picked.length === 0 || lacking.length > 0}
					data-testid="stock-assign-save"
				>
					{t('gifts.stock.assign.save', { count: picked.length })}
				</Button>
			</footer>
		</form>
	{/if}
</dialog>
