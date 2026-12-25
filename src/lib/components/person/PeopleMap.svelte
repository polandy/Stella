<script lang="ts">
	import RelationshipMap from '#lib/components/graph/RelationshipMap.svelte';
	import { formerOnlyNeighbours } from '#lib/graph/model/person-map.js';
	import { withoutRelationships } from '#lib/graph/model/without-pending.js';
	import { groupPeople } from '#lib/relationships/people-groups.js';
	import { otherEndRole } from '#lib/relationships/roles.js';
	import { useRemovals } from '#lib/undo/context.svelte.js';
	import { removalKey } from '#lib/undo/keys.js';
	import type { PersonPageData } from './types';

	// The People card's map (docs/dev/05 §5.5): a server-drawn preview that enlarges into the explorer in the card or full screen.
	let { data }: { data: PersonPageData } = $props();

	const c = $derived(data.contact);
	const removals = useRemovals();

	// One node per person, in their first link's category; faces come from the graph slice, so the first paint matches the interactive map.
	const firstNameById = $derived(
		new Map(data.people.map((person) => [person.id, person.firstName]))
	);
	const photoById = $derived(
		new Map(data.graph.nodes.map((node) => [node.id, node.avatarPhotoId ?? null]))
	);
	// The map hides a link in its undo window as the list does (docs/dev/02 §2.23), so it does not vanish later like a slow save.
	const pendingRelationships = $derived(
		new Set(
			data.relationships
				.filter((r) => removals.isPending(removalKey('relationship', r.id)))
				.map((r) => r.id)
		)
	);
	const visibleGraph = $derived(withoutRelationships(data.graph, pendingRelationships, c.id));
	const deceasedIds = $derived(
		new Set(data.graph.nodes.filter((n) => n.deceased).map((n) => n.id))
	);
	const formerOnly = $derived(formerOnlyNeighbours(visibleGraph, c.id));
	const egoNodes = $derived.by(() => {
		const seen = new Set<string>();
		const out: {
			id: string;
			name: string;
			firstName: string;
			category: string;
			avatarPhotoId: string | null;
			former: boolean;
			deceased: boolean;
		}[] = [];
		// In the list's order, so the strip's innermost faces are the list's first.
		const ordered = groupPeople(
			data.relationships
				.filter((r) => !pendingRelationships.has(r.id))
				.map((r) => ({ ...r, role: otherEndRole(r) }))
		).flatMap((group) => group.rows);
		for (const r of ordered) {
			if (seen.has(r.otherContactId)) continue;
			seen.add(r.otherContactId);
			out.push({
				id: r.otherContactId,
				name: r.otherDisplayName,
				// The strip names each face; a record without a first name gives its first word.
				firstName: firstNameById.get(r.otherContactId) || r.otherDisplayName.split(/\s+/)[0],
				category: r.category,
				avatarPhotoId: photoById.get(r.otherContactId) ?? null,
				former: formerOnly.has(r.otherContactId),
				deceased: deceasedIds.has(r.otherContactId)
			});
		}
		return out;
	});
</script>

{#if egoNodes.length > 0}
	<!-- Keyed on the person: the peek panel's profile link stays in this route, and the explorer would keep the previous graph. -->
	{#key c.id}
		<RelationshipMap
			centerId={c.id}
			centerName={c.displayName}
			centerPhotoId={c.avatarPhotoId}
			graph={visibleGraph}
			nodes={egoNodes}
			fullGraphHref={(nodeId) => `/graph?center=${nodeId}`}
			mayAddParents={data.mayAddRelationships}
		/>
	{/key}
{/if}
