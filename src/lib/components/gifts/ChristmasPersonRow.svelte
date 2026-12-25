<script lang="ts">
	import * as v from 'valibot';
	import { enhance } from '#lib/forms/enhance.js';
	import { invalidateAll } from '$app/navigation';
	import { SvelteSet } from 'svelte/reactivity';
	import { tick } from 'svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import FormError from '#lib/components/ui/FormError.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import GiftBoughtButton from '#lib/components/person/GiftBoughtButton.svelte';
	import GiftGivenButton from '#lib/components/person/GiftGivenButton.svelte';
	import GiftGiveForm from '#lib/components/person/GiftGiveForm.svelte';
	import GiftStateMark from '#lib/components/person/GiftStateMark.svelte';
	import { QUICK_IDEA_TITLE_MAX } from '#lib/gifts/quick-idea.js';
	import type { GiftState } from '#lib/gifts/gifts.js';
	import { entryBeforeTakeOff, undoListAction, type ListState } from '#lib/gifts/christmas-list.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { contactSectionPath } from '#lib/people/sections.js';
	import { reveal } from '#lib/motion/motion.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { removalKey } from '#lib/undo/keys.js';
	import { reachability } from '#lib/pwa/reachability.svelte.js';
	import { postListAction, refusalOf } from '#lib/gifts/christmas-list-post.svelte.js';
	import { submitAction } from '#lib/undo/submit-action.js';

	// One person of the Christmas card (docs/dev/02 §2.25.18): the row unfolds to their gifts, each given or bought in one tap, and one field for a new idea.
	interface Props {
		row: {
			contactId: string;
			name: string;
			firstName: string;
			avatarPhotoId: string | null;
			state: ListState;
			gifts: {
				id: string;
				title: string;
				state: GiftState;
				hiddenFromRecipient: boolean;
				ours: boolean;
			}[];
			readyTitles: string[];
			lastYear: string | null;
			byHand: boolean;
		};
		line: string;
		chipClass: string;
		chipText: string;
		today: string;
		onError: (message: string | null) => void;
	}
	let { row, line, chipClass, chipText, today, onError }: Props = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const removals = useRemovals();

	let open = $state(false);
	const away = new SvelteSet<string>();
	let changing = $state<string | null>(null);
	let giveError = $state<string | null>(null);
	let ideaError = $state<string | null>(null);
	let field = $state<HTMLInputElement>();
	let alive = true;
	$effect(() => () => {
		alive = false;
	});
	const panelId = $derived(`christmas-${row.contactId}`);

	// A line in its undo window or on its way is gone; only a bought or open idea can be given.
	const shown = $derived(
		row.gifts.filter(
			(gift) =>
				(gift.state === 'idea' || gift.state === 'bought') &&
				!away.has(gift.id) &&
				!removals.isPending(removalKey('gift', gift.id))
		)
	);
	const setAway = (id: string) => (gone: boolean) => (gone ? away.add(id) : away.delete(id));
	const changingGift = $derived(row.gifts.find((gift) => gift.id === changing));

	const Refusal = v.object({
		ideaError: v.optional(v.object({ message: v.string() })),
		giftError: v.optional(v.string()),
		giftRowError: v.optional(v.object({ message: v.string() })),
		ideaAdded: v.optional(v.object({ giftId: v.string() }))
	});
	const readResult = (data: unknown) => {
		const parsed = v.safeParse(Refusal, data);
		return parsed.success ? parsed.output : {};
	};
	const messageOf = (data: unknown): string | null => {
		const read = readResult(data);
		return (
			('ideaError' in read ? read.ideaError?.message : undefined) ??
			('giftError' in read ? read.giftError : undefined) ??
			('giftRowError' in read ? read.giftRowError?.message : undefined) ??
			null
		);
	};

	const offline = $derived(!reachability.reachable);

	async function putBack() {
		const ok = await postListAction(undoListAction(entryBeforeTakeOff(row)), row.contactId);
		await invalidateAll();
		if (!ok) removals.notify(t('errors.gift.couldNotSave'));
	}

	async function takeBack(giftId: string) {
		const body = new FormData();
		body.set('giftId', giftId);
		body.set('contactId', row.contactId);
		try {
			await submitAction((url, init) => window.fetch(url, init), '/gifts?/removeIdea', body);
		} catch {
			removals.notify(t('errors.gift.couldNotSave'));
		}
		await invalidateAll();
	}
</script>

<li class="border-t border-border-subtle first:border-t-0" data-testid="gift-christmas-person">
	<button
		type="button"
		class="flex min-h-11 w-full items-center gap-2 py-1.5 text-left hover:bg-card-hover"
		aria-expanded={open}
		aria-controls={open ? panelId : undefined}
		aria-label={t('gifts.christmas.toggle', { name: row.firstName })}
		aria-describedby="{panelId}-line {panelId}-chip"
		onclick={() => (open = !open)}
	>
		<Avatar id={row.contactId} name={row.name} avatarPhotoId={row.avatarPhotoId} size={28} />
		<span class="min-w-0 flex-1">
			<span class="block truncate font-medium text-fg" title={row.name}>{row.firstName}</span>
			<span id="{panelId}-line" class="block truncate text-sm text-fg-muted">{line}</span>
		</span>
		<span
			id="{panelId}-chip"
			class="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold {chipClass}"
			data-testid="gift-christmas-chip"
		>
			{chipText}
		</span>
		<span class="shrink-0 text-fg-muted transition-transform" class:rotate-180={open}>
			<Icon name="expand" size={16} />
		</span>
	</button>
	{#if open}
		<div id={panelId} class="pb-3 pl-9" transition:reveal data-testid="gift-christmas-panel">
			<ul>
				{#each shown as gift (gift.id)}
					<li
						class="flex flex-wrap items-center gap-x-3 gap-y-2 py-1.5"
						data-testid="gift-christmas-gift"
					>
						<GiftStateMark state={gift.state} />
						<span class="min-w-0 flex-1 basis-32 break-words text-fg">
							{gift.title}
							{#if gift.hiddenFromRecipient}
								<span
									class="ml-1 inline-flex items-center gap-1 text-xs text-fg-muted"
									data-testid="gift-surprise"
								>
									<Icon name="surprise" size={11} />{t('gifts.surprise.inline', {
										name: row.firstName
									})}
								</span>
							{/if}
						</span>
						<span class="flex flex-wrap gap-2">
							{#if gift.state === 'idea'}
								<GiftBoughtButton
									{gift}
									bought
									word={gift.ours ? 'bought' : 'done'}
									contactId={row.contactId}
									onAway={setAway(gift.id)}
								/>
							{/if}
							<GiftGivenButton
								{gift}
								contactId={row.contactId}
								{today}
								onAway={setAway(gift.id)}
								onChangeDay={() => {
									if (!alive) return false;
									giveError = null;
									changing = gift.id;
									open = true;
									return true;
								}}
							/>
						</span>
					</li>
				{/each}
			</ul>
			{#if changingGift}
				<GiftGiveForm
					gift={changingGift}
					day={today}
					occasion="christmas"
					error={giveError}
					fields={{ contactId: row.contactId }}
					onCancel={() => (changing = null)}
					submit={() =>
						async ({ result, update }) => {
							giveError = result.type === 'failure' ? messageOf(result.data) : null;
							if (result.type !== 'failure') changing = null;
							await update();
						}}
				/>
			{/if}
			<form
				method="POST"
				action="?/addIdea"
				class="mt-2 flex flex-wrap items-start gap-2"
				use:enhance={({ formData, cancel }) => {
					if (String(formData.get('title') ?? '').trim() === '') {
						cancel();
						ideaError = t('gifts.christmas.ideaMissing');
						void tick().then(() => field?.focus());
						return;
					}
					ideaError = null;
					return async ({ result, update }) => {
						if (result.type === 'failure') {
							ideaError = messageOf(result.data);
							return;
						}
						await update();
						if (result.type !== 'success') return;
						const added =
							'ideaAdded' in readResult(result.data)
								? readResult(result.data).ideaAdded
								: undefined;
						if (added)
							removals.notify(
								t('gifts.christmas.ideaNoted', { name: row.firstName }),
								() => void takeBack(added.giftId)
							);
					};
				}}
			>
				<input type="hidden" name="contactId" value={row.contactId} />
				<div class="min-w-0 flex-1 basis-40">
					<input
						bind:this={field}
						name="title"
						maxlength={QUICK_IDEA_TITLE_MAX}
						type="text"
						autocomplete="off"
						class="min-h-11 w-full rounded-control border border-border bg-bg px-3 text-fg"
						placeholder={t('gifts.christmas.ideaFor', { name: row.firstName })}
						aria-label={t('gifts.christmas.ideaFor', { name: row.firstName })}
						aria-invalid={ideaError !== null}
						oninput={() => (ideaError = null)}
					/>
					<FormError message={ideaError} variant="inline" />
				</div>
				<Button variant="secondary" size="sm">{t('gifts.christmas.add')}</Button>
			</form>
			{#if row.state === 'nothing'}
				<form
					method="POST"
					action="?/takeOffList"
					class="mt-2"
					use:enhance={() => {
						onError(null);
						return async ({ result, update }) => {
							if (result.type === 'failure') {
								const message = refusalOf(result.data);
								onError(message ?? t('errors.gift.couldNotSave'));
								return;
							}
							await update();
							if (result.type === 'redirect')
								removals.notify(
									t('gifts.christmas.isOff', { name: row.firstName }),
									() => void putBack()
								);
						};
					}}
				>
					<input type="hidden" name="contactId" value={row.contactId} />
					<Button
						variant="ghost"
						size="sm"
						class="pointer-coarse:min-h-11"
						disabled={offline}
						title={offline ? t('share.blocked.offline') : undefined}
						aria-label={t('gifts.christmas.takeOffLabel', { name: row.firstName })}
					>
						{t('gifts.christmas.takeOff')}
					</Button>
				</form>
			{/if}
			<a
				href={contactSectionPath(row.contactId, 'gifts')}
				class="mt-2 inline-block text-sm text-link hover:underline"
			>
				{t('gifts.christmas.openPage', { name: row.firstName })}
			</a>
		</div>
	{/if}
</li>
