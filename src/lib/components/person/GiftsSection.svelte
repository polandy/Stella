<script lang="ts">
	import { issueCommandOrNull } from '#lib/commands/issue.svelte.js';
	import { browser } from '$app/env';
	import { deviceDay, writersDay } from '#lib/dates/today.js';
	import { afterNavigate } from '$app/navigation';
	import Button from '#lib/components/ui/Button.svelte';
	import Section from '#lib/components/ui/Section.svelte';
	import Tabs from '#lib/components/ui/Tabs.svelte';
	import { cardShape } from '#lib/people/empty-cards.js';
	import { datesEditorPath } from '#lib/people/identity-card.js';
	import { sectionAnchor } from '#lib/people/sections.js';
	import { refocusOpenForm, type OpenableCardProps } from './QuickActions.svelte';
	import {
		GIFT_FORM_HEADING,
		asksForGiftIdea,
		byYear,
		giftTabs,
		splitIdeas,
		type GiftTab
	} from '#lib/gifts/card.js';
	import type { AddableGiftState } from '#lib/gifts/gifts.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { keepable } from '#lib/pwa/keepable.js';
	import { isKept, type KeptOf } from '#lib/pwa/outbox.js';
	import { outbox } from '#lib/pwa/outbox.svelte.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { removalKey } from '#lib/undo/keys.js';
	import { sayAddedTo } from '#lib/undo/added-toast.svelte.js';
	import { savedEnhance } from '#lib/undo/saved.js';
	import { birthOf } from '#lib/when/resolve.js';
	import { giftAddCommand } from './gift-add-command';
	import { giverChoicesOf } from './giver-choices';
	import { tick } from 'svelte';
	import GiftForm from './GiftForm.svelte';
	import GiftGives from './GiftGives.svelte';
	import GiftGivesForm from './GiftGivesForm.svelte';
	import GiftsKept from './GiftsKept.svelte';
	import GiftsMenu from './GiftsMenu.svelte';
	import GiftGroupPanel from '#lib/components/gifts/GiftGroupPanel.svelte';
	import GiftRecordSheet from '#lib/components/gifts/GiftRecordSheet.svelte';
	import { nextGiftDay } from '#lib/gifts/idea-list.js';
	import { plannedOfPerson } from '#lib/gifts/record-given.js';
	import { alsoFor, opensGiftGroup } from '#lib/gifts/group-panel.js';
	import GiftIdeas from './GiftIdeas.svelte';
	import GiftRow from './GiftRow.svelte';
	import type { GroupLink, PersonPageData } from './types';

	// The Gifts card (docs/dev/02 §2.25), one tab per kind; with nothing noted it is one line (docs/dev/05 §5.5) and *+ Given* joins the ⋯ menu.
	let { data, form, open = $bindable() }: OpenableCardProps = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const removals = useRemovals();
	const c = $derived(data.contact);
	// The writer's day, as the story's forms take it.
	const today = $derived(writersDay(data.today, browser ? deviceDay() : null));

	// A gift in its undo window (docs/dev/02 §2.23) is gone, and so is an open one whose group's *Remove all open* is (docs/dev/02 §2.25.11).
	const shown = $derived(
		data.gifts.filter(
			(g) =>
				!removals.isPending(removalKey('gift', g.id)) &&
				!(
					g.groupId &&
					g.state !== 'given' &&
					removals.isPending(removalKey('gift-group', `remove/${g.groupId}`))
				)
		)
	);
	const birth = $derived(birthOf(c));
	// Where a gift with no time at all is filed, the same day `/gifts` names (docs/dev/02 §2.25.13).
	const nextDay = $derived(nextGiftDay(data.giftBirthday, today));
	const estimateHref = $derived(datesEditorPath(c.id));
	// Ideas waiting for an age or a day are folded away, and out of the count (docs/dev/02 §2.25.8).
	const ideas = $derived(
		splitIdeas(
			shown.filter((g) => g.state === 'idea'),
			birth,
			data.today
		)
	);
	// Bought ones wait under *Ready to give*, out of the count (docs/dev/02 §2.25.9).
	const ready = $derived(shown.filter((g) => g.state === 'bought'));
	const given = $derived(shown.filter((g) => g.state === 'given'));
	const received = $derived(shown.filter((g) => g.state === 'received'));
	const tabs = $derived(
		giftTabs({
			ideas: ideas.open.length,
			given: given.length,
			received: received.length,
			gives: data.gives.length
		})
	);

	// Whom *Wer schenkt?* offers: the person's living links, then the household (docs/dev/02 §2.25.12).
	const givers = $derived(giverChoicesOf(data, t));

	// Whose gifts the household hands over itself, *besorgt* rather than *erledigt* (D17).
	const householdGiverIds = $derived(new Set(data.householdGivers.map((giver) => giver.id)));

	let tab = $state<GiftTab>('ideas');
	// The Received tab leaves with its last gift; the card falls back to the ideas.
	const current = $derived(tabs.some((entry) => entry.tab === tab) ? tab : 'ideas');

	/** Gifts noted here while Stella was out of reach (docs/dev/02 §2.18), until they are sent. */
	const kept = $derived(
		outbox.mine.filter(
			(item): item is KeptOf<'gift.add'> =>
				isKept(item, 'gift.add') && item.command.payload.contactId === c.id
		)
	);
	const holdsSomething = $derived(shown.length > 0 || kept.length > 0 || data.gives.length > 0);
	const line = $derived(cardShape('gifts', holdsSomething) === 'line');

	// Which form the card's one form slot holds; *+ Idea* is its own button, so it is the rest.
	let adding = $state<AddableGiftState | 'gives'>('idea');
	$effect(() => {
		if (!open) adding = 'idea';
	});
	function startAdding(kind: AddableGiftState | 'gives', close?: () => void) {
		close?.();
		adding = kind;
		open = true;
	}
	/** Opens the idea form and brings the reader to it (docs/dev/05 §5.5). */
	export async function addIdea() {
		startAdding('idea');
		await tick();
		refocusOpenForm(document.getElementById(sectionAnchor('gifts')), 'form[action="?/addGift"]');
	}
	// The palette's *Gift idea for …* opens the idea form (docs/dev/05 §5.4), on a navigation only, so a save's reload does not reopen it.
	afterNavigate(({ to }) => {
		if (!to) return;
		if (asksForGiftIdea(to.url)) startAdding('idea');
		const asked = opensGiftGroup(to.url);
		if (asked && data.giftGroups.some((group) => group.id === asked)) openGroupId = asked;
	});
	const closeAdding = () => (open = false);

	// Noting a gift saves through the outbox, keeping it when Stella cannot take it (docs/dev/02 §2.18).
	const keepGift = $derived(
		keepable(
			{
				toCommand: (formData, id) => issueCommandOrNull(giftAddCommand(formData, id, c.id)),
				about: c.displayName,
				errorKey: 'giftError',
				onApplied: (result, command) => {
					const gift = command.type === 'gift.add' ? command.payload : null;
					if (gift?.state === 'idea') sayAddedTo({ removals, t }, 'idea', c, result);
					else removals.notify(t('components.saved'));
					// A gift just saved shows under its own tab.
					if (gift) tab = gift.state === 'idea' ? 'ideas' : gift.state;
					closeAdding();
				},
				onKept: closeAdding
			},
			savedEnhance(removals, t('components.saved'), closeAdding)
		)
	);

	// *Who has it?* for the one open idea several people get (docs/dev/02 §2.25.11).
	let openGroupId = $state<string | null>(null);
	const openGroup = $derived(data.giftGroups.find((group) => group.id === openGroupId) ?? null);
	function groupOf(gift: PersonPageData['gifts'][number]): GroupLink | null {
		const group = gift.groupId && data.giftGroups.find((found) => found.id === gift.groupId);
		if (!group) return null;
		return { names: alsoFor(group.members, c.id), open: () => (openGroupId = group.id) };
	}
	const rowError = (giftId: string): string | null =>
		form?.giftRowError && form.giftRowError.giftId === giftId ? form.giftRowError.message : null;

	// *Record given…* (docs/dev/02 §2.25.14): open on a passed occasion's day, or on the latest.
	let recording = $state(false);
	let recordStart = $state<string | null>(null);
	function startRecording(on: string | null, close?: () => void) {
		close?.();
		recordStart = on;
		recording = true;
	}
	const planned = $derived(plannedOfPerson(shown, { id: c.id, name: c.displayName }, birth, today));
</script>

<Section
	id={sectionAnchor('gifts')}
	title={t('gifts.title')}
	addLabel={t('gifts.addIdea')}
	empty={line ? t('gifts.none') : undefined}
	error={form?.giftError ?? null}
	bind:open
>
	{#snippet action()}
		{#if !line && !open}
			<Button
				variant="ghost"
				size="sm"
				type="button"
				icon="add"
				onclick={() => startAdding('given')}
			>
				{t('gifts.addGiven')}
			</Button>
		{/if}
	{/snippet}
	{#snippet menu()}
		<GiftsMenu
			{line}
			contactId={c.id}
			name={c.displayName}
			onAdd={startAdding}
			onRecord={(close) => startRecording(null, close)}
			onGives={(close) => startAdding('gives', close)}
		/>
	{/snippet}

	<GiftsKept {kept} />

	{#if shown.length > 0 || data.gives.length > 0}
		<Tabs
			tabs={tabs.map((entry) => entry.tab)}
			chosen={current}
			onchoose={(next) => (tab = next)}
			label={t('gifts.tabs.label')}
			idPrefix="gift-tab"
			panel="gift-panel"
			class="mb-2"
		>
			{#snippet content(which)}
				{@const count = tabs.find((entry) => entry.tab === which)?.count ?? null}
				{t(`gifts.tab.${which}`)}{#if count !== null}<span class="tabular-nums">
						{` · ${count}`}
					</span>{/if}
			{/snippet}
		</Tabs>

		<div role="tabpanel" id="gift-panel" aria-labelledby="gift-tab-{current}" data-tab={current}>
			{#if current === 'ideas'}
				<GiftIdeas
					open={ideas.open}
					waiting={ideas.waiting}
					{ready}
					gifts={shown}
					name={c.displayName}
					{today}
					{birth}
					{nextDay}
					{estimateHref}
					{rowError}
					onGiven={() => (tab = 'given')}
					recipientIsMember={data.recipientIsMember}
					{groupOf}
					{givers}
					householdGivers={householdGiverIds}
					places={data.giftPlaces}
					onRecord={(on) => startRecording(on)}
				/>
			{:else if current === 'gives'}
				<GiftGives gives={data.gives} name={c.displayName} {today} />
			{:else}
				{@const list = current === 'given' ? given : received}
				{#if list.length === 0}
					<p class="py-2 text-sm text-fg-muted">{t('gifts.given.empty')}</p>
				{:else}
					{#each byYear(list) as year (year.year)}
						<h3
							class="mt-3 mb-0.5 text-xs font-semibold tracking-wide text-fg-subtle uppercase first:mt-0"
						>
							{year.year}
						</h3>
						<ul class="flex flex-col" data-testid="gift-year">
							{#each year.gifts as gift (gift.id)}
								<GiftRow
									{gift}
									gifts={shown}
									{today}
									{birth}
									{nextDay}
									{estimateHref}
									error={rowError(gift.id)}
									onGiven={() => (tab = 'given')}
									name={c.displayName}
									recipientIsMember={data.recipientIsMember}
									group={groupOf(gift)}
									{givers}
									householdGivers={householdGiverIds}
									places={data.giftPlaces}
								/>
							{/each}
						</ul>
					{/each}
				{/if}
			{/if}
		</div>
	{/if}

	{#if openGroup}
		<GiftGroupPanel
			group={openGroup}
			contactId={c.id}
			people={data.people}
			{today}
			error={form?.giftGroupError?.groupId === openGroup.id ? form.giftGroupError.message : null}
			bind:open={() => openGroupId !== null, (next) => !next && (openGroupId = null)}
		/>
	{/if}

	{#snippet editor()}
		<!-- A fresh form per kind: what an idea folds away, a given gift asks for. -->
		{#key adding}
			{#if adding === 'gives'}
				<GiftGivesForm
					giver={{ id: c.id, name: c.displayName }}
					{givers}
					keepFrom={data.keepFrom}
					{today}
					onSaved={() => ((tab = 'gives'), closeAdding())}
					onCancel={closeAdding}
				/>
			{:else}
				<GiftForm
					kind={adding}
					gifts={shown}
					heading={t(GIFT_FORM_HEADING[adding], { name: c.displayName })}
					action="?/addGift"
					submit={keepGift}
					{today}
					{birth}
					{estimateHref}
					canChooseVisibility
					recipient={data.recipientIsMember ? c.displayName : null}
					{givers}
				/>
			{/if}
		{/key}
	{/snippet}
</Section>

<!-- Outside the card, so it opens from the menu while the card is a line. -->
<GiftRecordSheet
	bind:open={recording}
	recipient={{ id: c.id, name: c.displayName }}
	{birth}
	{today}
	{planned}
	start={recordStart}
	people={givers.people}
	ties={givers.ties}
	household={givers.household}
	gifts={shown}
	error={form && 'giftRecordError' in form ? (form.giftRecordError ?? null) : null}
/>
