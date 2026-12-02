<script lang="ts">
	import Button from '#lib/components/ui/Button.svelte';
	import Section from '#lib/components/ui/Section.svelte';
	import { sectionAnchor } from '#lib/people/sections.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import {
		exclusionFor,
		type ANY_PARENT_KIND,
		type Exclusion
	} from '#lib/relationships/exclusions.js';
	import type { ParentKind } from '#lib/relationships/parent-kinds.js';
	import type { RelationshipCategory } from '#lib/relationships/categories.js';
	import { relationshipTypeLabel } from '#lib/relationships/labels.js';
	import { foldPeople, groupPeople, type HiddenGroup } from '#lib/relationships/people-groups.js';
	import { otherEndRole } from '#lib/relationships/roles.js';
	import { offeredChoice, relationshipTypeOptions } from '#lib/relationships/type-options.js';
	import type { SelectablePerson } from '#lib/people/select.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { removalKey, type RemovalKind } from '#lib/undo/keys.js';
	import { tick, untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { glide } from '#lib/motion/motion.svelte.js';
	import { scrollToShow, showOpenedForm } from '#lib/motion/scroll.svelte.js';
	import { scrollBehavior } from '#lib/motion/motion.js';
	import AddRelationshipForm from './AddRelationshipForm.svelte';
	import FoldedGroups from './FoldedGroups.svelte';
	import HowConnectedPrompt from './HowConnectedPrompt.svelte';
	import KeptLinks from './KeptLinks.svelte';
	import KinPanels from './KinPanels.svelte';
	import PeopleMap from './PeopleMap.svelte';
	import RelationshipList from './RelationshipList.svelte';
	import RelationshipsMenu from './RelationshipsMenu.svelte';
	import type { PersonForm, PersonPageData } from './types';

	// Who someone is connected to (docs/dev/02 §2.4): holds the add form's state so it outlives closing the form; header *Edit*, `+` and ⋯ (docs/dev/05 §5.5).
	let {
		data,
		form,
		otherContacts,
		showTogether,
		tracingPath = $bindable(false)
	}: {
		data: PersonPageData;
		form: PersonForm;
		/** Candidate targets for a new relationship: everyone visible but this person. */
		otherContacts: PersonPageData['people'];
		/** A row's *Together*: the Photos card shows this person's photos with the one named. */
		showTogether: (contactId: string) => void;
		/** Whether "How are we connected?" is asking who; the identity card's ⋯ menu opens it too. */
		tracingPath?: boolean;
	} = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const c = $derived(data.contact);

	let relateOpen = $state(untrack(() => data.relateTo) !== null);
	/** The card's edit mode: *Edit* and remove on every row, *Confirm* on every worked-out one. */
	let editing = $state(false);
	/** The list and the worked-out relatives unfolded, by the card's one *Show more*. */
	let expanded = $state(false);

	// A primitive, so a reload of this person's data is not read as a new person; someone else's card opens quiet.
	const contactId = $derived(c.id);
	$effect(() => {
		void contactId;
		editing = false;
		expanded = false;
	});

	// A row in its undo window (docs/dev/02 §2.23) is gone from the list and back on *Undo*; the counts follow.
	const removals = useRemovals();
	const shown = <T extends { id: string }>(kind: RemovalKind, rows: T[]) =>
		rows.filter((row) => !removals.isPending(removalKey(kind, row.id)));
	const visibleRelationships = $derived(shown('relationship', data.relationships));
	// A link added during the visit unfolds the card, so the new person is not hidden; counted per person.
	let seenLinks = { contactId: '', count: 0 };
	$effect(() => {
		const id = contactId;
		const count = visibleRelationships.length;
		if (seenLinks.contactId === id && count > seenLinks.count) expanded = true;
		seenLinks = { contactId: id, count };
	});
	// What the fold leaves out (docs/dev/05 §5.5); edit mode unfolds it, as a hidden row cannot be corrected.
	const unfolded = $derived(expanded || editing);
	const fold = $derived(
		foldPeople(
			groupPeople(visibleRelationships.map((rel) => ({ ...rel, role: otherEndRole(rel) }))),
			data.derivedKin.length,
			unfolded
		)
	);

	// Empty unless the page was asked to relate somebody (`?relate=`, docs/dev/02 §2.22.1): a prefilled name would read as an answer.
	let relationshipTargetId = $state<string[]>(
		untrack(() => (data.relateTo ? [data.relateTo] : []))
	);
	function closeRelate() {
		relateOpen = false;
		relationshipTargetId = [];
	}
	// Watched so the form can fill in what it knows: a family link began on the younger one's birthday (docs/dev/02 §2.4).
	const relationshipChoices = $derived(relationshipTypeOptions(data.relationshipTypes));
	/** "Child of Anna Brunner and Bert Brunner", for a kept link or batch. */
	function keptLinkLabel(typeChoice: string, targetIds: readonly string[]): string {
		const option = relationshipChoices.find((o) => o.value === typeChoice);
		const names = new Intl.ListFormat(i18n.intlLocale, { type: 'conjunction' }).format(
			targetIds
				.map((id) => otherContacts.find((p) => p.id === id)?.displayName ?? '')
				.filter(Boolean)
		);
		return option ? `${relationshipTypeLabel(t, option.type, option.side)} ${names}` : names;
	}
	/** Empty until the picker is touched, unless the page was asked for a type (`?as=`, docs/dev/02 §2.7). */
	let relationshipChoice = $state(untrack(() => offeredChoice(relationshipChoices, data.relateAs)));
	// A new ask while open opens the form again; the same ask on a save's reload must not reopen it.
	let lastAsk = untrack(() => `${data.relateTo}|${data.relateAs}`);
	$effect(() => {
		const ask = `${data.relateTo}|${data.relateAs}`;
		if (ask === lastAsk) return;
		lastAsk = ask;
		const target = data.relateTo;
		if (target === null) return;
		untrack(() => {
			relateOpen = true;
			relationshipTargetId = target ? [target] : [];
			relationshipChoice = offeredChoice(relationshipChoices, data.relateAs);
		});
	});
	/** People named through the picker itself are not in `otherContacts` yet (docs/dev/02 §2.2.2). */
	let pickedTargets = $state<SelectablePerson[]>([]);
	// A refused batch is marked on the open form's chips; one refused from *Add all* has no form, so the section's line says it.
	const refusedPeople = $derived(
		form && 'refusals' in form && Array.isArray(form.refusals) ? form.refusals.length : 0
	);
	// The use-case's own pure rules over the loaded facts (docs/dev/02 §2.4): an entry that would be refused is greyed out with its reason.
	const exclusionOf = (
		option: { type: { key: string; category: RelationshipCategory }; side: 'forward' | 'reverse' },
		targetId: string | null | undefined,
		exceptId: string | null = null,
		former = false,
		parentKind?: ParentKind | typeof ANY_PARENT_KIND
	): Exclusion | null =>
		targetId
			? exclusionFor(data.exclusionFacts, {
					subjectId: c.id,
					targetId,
					type: { key: option.type.key, category: option.type.category },
					side: option.side,
					exceptId,
					former,
					parentKind
				})
			: null;
	/** Whoever a reason is about; both people are on the page already. */
	const nameOfContact = (contactId: string): string =>
		contactId === c.id
			? c.displayName
			: (otherContacts.find((person) => person.id === contactId)?.displayName ?? '');
	/** Opens "How are we connected?" (`HowConnectedPrompt`) and hands it the cursor — the question is the next thing to answer. */
	async function askHowConnected() {
		tracingPath = true;
		await tick();
		const card = document.getElementById(sectionAnchor('relationships'));
		if (card) showOpenedForm(card, document.getElementById('path-target'));
	}

	// *Show fewer* sits under its list, so the page follows it once shut (docs/dev/05 §5.11); only that button, not *Done*, moves the page.
	let peopleColumn = $state<HTMLElement>();
	let foldedFromToggle = false;
	function toggleShowMore() {
		foldedFromToggle = expanded;
		expanded = !expanded;
	}
	// A group on the fold's line unfolds the whole card, then scrolls to it with a tint and focus on its heading (docs/dev/05 §5.11).
	let landOnGroup: HiddenGroup['group'] | null = null;
	function showGroup(group: HiddenGroup['group']) {
		landOnGroup = group;
		expanded = true;
	}
	function settled() {
		if (landOnGroup !== null) {
			const target = peopleColumn?.querySelector<HTMLElement>(
				`[data-people-group="${landOnGroup}"]`
			);
			landOnGroup = null;
			if (!target) return;
			scrollToShow(target, 'start');
			target.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true });
			if (!prefersReducedMotion.current) {
				// The token itself, read off the page: a keyframe holds a colour, not a reference.
				const tint = getComputedStyle(target).getPropertyValue('--primary-soft');
				target.animate(
					[
						{ backgroundColor: tint },
						{ backgroundColor: tint, offset: 0.4 },
						{ backgroundColor: 'transparent' }
					],
					{ duration: LANDING_TINT_MS, easing: 'ease-out' }
				);
			}
			return;
		}
		if (!foldedFromToggle) return;
		foldedFromToggle = false;
		peopleColumn?.querySelector('[data-people-toggle]')?.scrollIntoView({
			block: 'nearest',
			behavior: scrollBehavior(prefersReducedMotion.current)
		});
	}
	/** How long the tint on a group just landed on takes to fade. */
	const LANDING_TINT_MS = 1200;

	/** Nothing to correct on an empty card, so it offers no *Edit*. */
	const editable = $derived(visibleRelationships.length > 0 || data.derivedKin.length > 0);
</script>

<Section
	id={sectionAnchor('relationships')}
	title={t('contact.section.relationships')}
	count={visibleRelationships.length}
	addLabel={t('contact.relationships.add')}
	error={refusedPeople > 0 && relateOpen ? null : (form?.error ?? null)}
	iconAdd
	bind:open={relateOpen}
>
	{#snippet action()}
		{#if editable}
			<Button
				type="button"
				variant="ghost"
				size="sm"
				icon={editing ? 'done' : 'rename'}
				onclick={() => (editing = !editing)}
				data-testid="relationships-edit"
			>
				{editing ? t('contact.relationships.editModeDone') : t('contact.relationships.editMode')}
			</Button>
		{/if}
	{/snippet}
	{#snippet menu()}
		<RelationshipsMenu
			contactId={c.id}
			reviewOpen={data.review.open}
			canAskHowConnected={otherContacts.length > 0}
			onAskHowConnected={askHowConnected}
		/>
	{/snippet}

	<KeptLinks contactId={c.id} labelOf={keptLinkLabel} />
	<HowConnectedPrompt bind:open={tracingPath} contact={c} people={otherContacts} />

	<!-- The map as a preview across the card's top, the list beneath (docs/dev/05 §5.5). -->
	<div class="flex flex-col gap-4">
		{#if visibleRelationships.length > 0}
			<PeopleMap {data} />
		{/if}
		<div class="min-w-0" bind:this={peopleColumn}>
			<!-- The box glides between heights as rows change; *Show more* rides its lower edge (docs/dev/05 §5.11). -->
			<div
				use:glide={{ key: `${unfolded}:${editing}`, onsettled: settled }}
				data-testid="people-rows"
			>
				<RelationshipList
					{data}
					{visibleRelationships}
					{relationshipChoices}
					{exclusionOf}
					{nameOfContact}
					{editing}
					expanded={unfolded}
					{showTogether}
					bind:relateOpen
				/>

				<KinPanels {data} {editing} kinShown={fold.workedOutShown} />

				{#if fold.hiddenGroups.length > 0}
					<FoldedGroups groups={fold.hiddenGroups} onShow={showGroup} />
				{/if}
			</div>

			{#if fold.hidden > 0 || (expanded && !editing)}
				<Button
					data-people-toggle
					type="button"
					variant="ghost"
					size="sm"
					class="mt-2"
					icon={expanded ? 'collapse' : 'expand'}
					aria-expanded={expanded}
					onclick={toggleShowMore}
				>
					{expanded
						? t('contact.relationships.showFewer')
						: t('contact.relationships.showMore', { count: fold.hidden })}
				</Button>
			{/if}
		</div>
	</div>

	{#snippet editor()}
		<AddRelationshipForm
			{data}
			{form}
			{otherContacts}
			{relationshipChoices}
			{exclusionOf}
			{nameOfContact}
			{closeRelate}
			{keptLinkLabel}
			bind:relationshipTargetId
			bind:relationshipChoice
			bind:pickedTargets
		/>
	{/snippet}
</Section>
