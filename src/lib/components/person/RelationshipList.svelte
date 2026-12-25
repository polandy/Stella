<script lang="ts">
	import { reveal } from '#lib/motion/motion.svelte.js';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import EmptyState from '#lib/components/ui/EmptyState.svelte';
	import RemoveButton from '#lib/components/ui/RemoveButton.svelte';
	import { dayLabel } from '#lib/dates/labels.js';
	import { useI18n } from '#lib/i18n/context.svelte.js';
	import { relationshipStatusLabel } from '#lib/relationships/labels.js';
	import { foldPeople, groupPeople } from '#lib/relationships/people-groups.js';
	import { tieSpan } from '#lib/relationships/period.js';
	import { otherEndRole, relationshipRoleLabel } from '#lib/relationships/roles.js';
	import { CURRENT_RELATIONSHIP_STATUS } from '#lib/relationships/status.js';
	import { offersTogether } from '#lib/immich/together.js';
	import { reachability } from '#lib/pwa/reachability.svelte.js';
	import { usePending } from '#lib/sync/context.svelte.js';
	import { trackPending } from '#lib/sync/pending.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { savedEnhance } from '#lib/undo/saved.js';
	import DeceasedMark from './DeceasedMark.svelte';
	import RelationshipEditForm from './RelationshipEditForm.svelte';
	import type { ExclusionOf, PersonPageData, RelationshipChoices } from './types';

	// The People card's list (docs/dev/05 §5.5), grouped by tie and folded once long; correcting or removing is the card's *Edit* mode (docs/dev/02 §2.4).
	let {
		data,
		visibleRelationships,
		relationshipChoices,
		exclusionOf,
		nameOfContact,
		editing,
		expanded,
		showTogether,
		relateOpen = $bindable()
	}: {
		data: PersonPageData;
		/** The person's links, less any on its way out (docs/dev/02 §2.23). */
		visibleRelationships: PersonPageData['relationships'];
		relationshipChoices: RelationshipChoices;
		exclusionOf: ExclusionOf;
		/** Whoever a reason is about; both people are on the page already. */
		nameOfContact: (contactId: string) => string;
		/** The card's edit mode: every row offers *Edit* and remove. */
		editing: boolean;
		/** Unfolded by the card's *Show more*; folded, only the first few show. */
		expanded: boolean;
		/** Whether the card's add form is open; the empty state offers to open it. */
		relateOpen: boolean;
		/** *Together*: the Photos card shows this person's photos with the one named. */
		showTogether: (contactId: string) => void;
	} = $props();

	const i18n = useI18n();
	const t = i18n.t;
	const c = $derived(data.contact);
	const removals = useRemovals();
	// A relationship change reloads the slow graph, so every path reports to the shell's one activity indicator (docs/dev/05 §5.7).
	const graphPending = usePending();

	// The face each person wears on the map, from the graph slice the page already holds.
	const photoById = $derived(
		new Map(data.graph.nodes.map((node) => [node.id, node.avatarPhotoId ?? null]))
	);
	/** A household's own type has no role noun; its far side's own words stand in. */
	function otherSideLabel(rel: PersonPageData['relationships'][number]): string | undefined {
		const type = data.relationshipTypes.find((candidate) => candidate.id === rel.typeId);
		if (!type) return undefined;
		return rel.side === 'forward' ? type.reverseLabel : type.forwardLabel;
	}
	const rows = $derived(
		visibleRelationships.map((rel) => ({
			...rel,
			role: otherEndRole(rel),
			roleLabel: relationshipRoleLabel(
				t,
				rel,
				data.tieWording[rel.otherContactId] ?? 'neutral',
				otherSideLabel(rel)
			)
		}))
	);

	/** Which relationship has its details open for correction; one at a time. */
	let editingRelationship = $state<string | null>(null);
	// Leaving edit mode closes an open correction with it, so it never waits behind a quiet row.
	$effect(() => {
		if (!editing) editingRelationship = null;
	});
	const savedRelationshipEdit = trackPending(
		graphPending,
		savedEnhance(removals, t('components.saved'), () => (editingRelationship = null))
	);

	// A fold never hides a row whose correction is open.
	const groups = $derived(groupPeople(rows));
	const folded = $derived(
		foldPeople(groups, data.derivedKin.length, expanded || editingRelationship !== null)
	);

	// *Together* (docs/dev/02 §2.24.8): an icon button on a partner, spouse, parent or child also in Immich; not offline and not in edit mode.
	const togetherWith = $derived(new Set(data.immich?.togetherWith ?? []));
	const offersTogetherOn = (rel: (typeof rows)[number]) =>
		!editing &&
		reachability.reachable &&
		togetherWith.has(rel.otherContactId) &&
		offersTogether(rel);
	const firstNameOf = (contactId: string, fallback: string) =>
		data.people.find((person) => person.id === contactId)?.firstName || fallback;
	function togetherLabel(rel: (typeof rows)[number]): string {
		const other = firstNameOf(rel.otherContactId, rel.otherDisplayName);
		const own = c.firstName || c.displayName;
		const selfId = data.user.selfContactId;
		if (rel.otherContactId === selfId) return t('immich.together.rowLabelWithYou', { name: own });
		if (c.id === selfId) return t('immich.together.rowLabelWithYou', { name: other });
		return t('immich.together.rowLabelPair', { first: own, second: other });
	}

	/** Years when the link has both ends, else the one end it has, said in words. */
	function spanLabel(rel: (typeof rows)[number]): string | null {
		const span = tieSpan(rel);
		if (!span) return null;
		if (span.kind === 'years') return span.text;
		const day = dayLabel(i18n, span.day);
		return span.kind === 'since'
			? t('contact.relationships.since', { day })
			: t('contact.relationships.until', { day });
	}

	/** What the line under a name says: the role first, then what else the link carries. */
	const detailsOf = (rel: (typeof rows)[number]): string =>
		[
			rel.roleLabel,
			rel.reading === CURRENT_RELATIONSHIP_STATUS ? null : relationshipStatusLabel(t, rel.reading),
			rel.description,
			spanLabel(rel)
		]
			.filter(Boolean)
			.join(' · ');
</script>

{#if visibleRelationships.length > 0}
	<div class="@container flex flex-col gap-3" data-testid="relationship-list">
		{#each folded.groups as group (group.group)}
			<section
				class="flex flex-col gap-1 rounded-control"
				aria-labelledby="people-group-{group.group}"
				data-people-group={group.group}
			>
				<!-- Where the fold's collapsed line hands the cursor once it has unfolded the card. -->
				<h3
					id="people-group-{group.group}"
					class="text-xs font-semibold tracking-wide text-fg-subtle uppercase"
					tabindex="-1"
				>
					{t(`contact.relationships.group.${group.group}`)} · {group.total}
				</h3>
				<!-- Edit mode gives every row its two buttons, so a row gets more of the width. -->
				<ul
					class="grid gap-x-3 {editing
						? 'grid-cols-1 @md:grid-cols-2 @3xl:grid-cols-3'
						: 'grid-cols-2 @lg:grid-cols-3 @3xl:grid-cols-4'}"
				>
					{#each group.rows as rel (rel.id)}
						<li class="flex min-w-0 items-center gap-0.5">
							<!-- The face and name are one link, named by the person and described by the line under it. -->
							<a
								href="/contacts/{rel.otherContactId}"
								aria-label={rel.otherIsDeceased
									? t('relationships.deceasedName', { name: rel.otherDisplayName })
									: rel.otherDisplayName}
								aria-describedby="people-tile-{rel.id}"
								class="flex min-w-0 flex-1 items-center gap-2.5 rounded-control px-1 py-1 hover:bg-card-hover"
							>
								<!-- The name follows, so the face is not read out a second time. -->
								<span class={['shrink-0', rel.otherIsDeceased && 'opacity-70']} aria-hidden="true">
									<Avatar
										id={rel.otherContactId}
										name={rel.otherDisplayName}
										avatarPhotoId={photoById.get(rel.otherContactId) ?? null}
										size={36}
									/>
								</span>
								<span class="flex min-w-0 flex-col">
									<!-- The padding reaches into the gap, where a dagger hangs. -->
									<span
										class="-mr-3.5 line-clamp-2 pr-3.5 leading-tight font-medium break-words text-fg"
									>
										{rel.otherDisplayName}{#if rel.otherIsDeceased}<DeceasedMark />{/if}
									</span>
									<!-- Cut short, never wrapped: the role is what the line is for. -->
									<span
										id="people-tile-{rel.id}"
										class="truncate text-xs text-fg-subtle"
										title={detailsOf(rel)}
									>
										{detailsOf(rel)}
									</span>
								</span>
							</a>
							{#if offersTogetherOn(rel)}
								<Button
									type="button"
									variant="ghost"
									size="sm"
									icon="photo"
									label={togetherLabel(rel)}
									title={t('immich.together.row')}
									data-testid="immich-together-row"
									onclick={() => showTogether(rel.otherContactId)}
								/>
							{/if}
							{#if editing}
								<span class="flex shrink-0 items-center">
									<Button
										type="button"
										variant="ghost"
										size="sm"
										icon="rename"
										label={t('contact.relationships.editLink', { name: rel.otherDisplayName })}
										aria-expanded={editingRelationship === rel.id}
										onclick={() =>
											(editingRelationship = editingRelationship === rel.id ? null : rel.id)}
									/>
									<RemoveButton
										kind="relationship"
										id={rel.id}
										action="?/removeRelationship"
										pending={graphPending}
										fields={{ relationshipId: rel.id }}
										label={t('contact.relationships.remove', { name: rel.otherDisplayName })}
										removed={t('contact.relationships.removed')}
									/>
								</span>
							{/if}
						</li>
						{#if editingRelationship === rel.id}
							<!-- Across the whole grid, under the tile it corrects. -->
							<li class="col-span-full" transition:reveal>
								<RelationshipEditForm
									{rel}
									{relationshipChoices}
									{exclusionOf}
									{nameOfContact}
									enhanced={savedRelationshipEdit}
									oncancel={() => (editingRelationship = null)}
								/>
							</li>
						{/if}
					{/each}
				</ul>
			</section>
		{/each}
	</div>
{:else}
	<!-- In place of the map: what it would show, and the step that starts it. -->
	<EmptyState
		compact
		icon="graph"
		title={t('contact.relationships.none', { name: c.displayName })}
		hint={t('contact.relationships.noneHint')}
	>
		{#if !relateOpen}
			<Button
				variant="primary"
				size="sm"
				icon="add"
				type="button"
				onclick={() => (relateOpen = true)}
			>
				{t('contact.relationships.addFirst', { name: c.displayName })}
			</Button>
		{/if}
	</EmptyState>
{/if}
