import type { Translate } from '#lib/i18n/translate.js';
import { captionWords } from '#lib/graph/caption-words.js';
import { slotElements, toCytoscapeElements } from '#lib/graph/cytoscape/elements.js';
import { edgeWords, treeRoleWords } from '#lib/graph/edge-words.js';
import { groupingApplies, labelsSwitchOf } from '#lib/graph/explorer-look.js';
import type { ExplorerState } from '#lib/graph/explorer-state.js';
import { edgeLabelsFit, linesDrawn } from '#lib/graph/layout/legibility.js';
import { expandWouldAdd } from '#lib/graph/model/expand-offer.js';
import { familyLinksAmong } from '#lib/graph/model/generations.js';
import { applyFilters, mergeModels } from '#lib/graph/model/graph-model.js';
import { hiddenNeighbourCounts } from '#lib/graph/model/hidden-neighbours.js';
import { impliedKinshipEdgeIds } from '#lib/graph/model/implied-kinship.js';
import {
	auntUncleSlots,
	isParentSlot,
	missingParentSlots,
	slotLine,
	slotsShown,
	type ParentSlot
} from '#lib/graph/model/missing-parents.js';
import { outsideTheFamily } from '#lib/graph/layout/family-tree.js';
import { canExpand, hasLinks, ringsFrom } from '#lib/graph/model/rings.js';
import {
	groupByRole,
	linksOfGrouped,
	type EdgeBundle,
	type RoleGrouping,
	type RoleGroup
} from '#lib/graph/model/role-groups.js';
import { shelfCaptions } from '#lib/graph/model/shelf-captions.js';
import { shownOnCanvas } from '#lib/graph/model/shown-on-canvas.js';
import { rolesTowards } from '#lib/graph/model/tree-roles.js';
import { hiddenInTree } from '#lib/graph/model/tree-shown.js';
import type { GraphEdge, GraphFilters, GraphModel, GraphNode } from '#lib/graph/model/types.js';
import { graphFiltersFor } from '#lib/graph/model/view-filters.js';
import { selectionAsked } from '#lib/graph/tree-view.js';
import { privateCount, type ExportChoices } from '#lib/graph/tree-export.js';
import { exportScene } from '#lib/graph/tree-export-scene.js';

/** One getter per input, so a derived re-runs only when its own input changes. */
export interface ExplorerViewInput {
	/** The graph the explorer may reach, as the server delivered it. */
	graph: () => GraphModel;
	/** What the reader has opened up of it. */
	model: () => GraphModel;
	ui: () => ExplorerState;
	centerId: () => string | null;
	compact: () => boolean;
	maxRings: () => number;
	mayAddParents: () => boolean;
}

/** The map as the explorer shows it, worked out from what was opened up and how it is looked at. */
export interface ExplorerView {
	/** The tree around a person, which writes who everybody is under each name. */
	readonly rolesInstead: boolean;
	/** The Labels switch as it stands now. */
	readonly labelsSwitch: boolean;
	/** Every line is named, since the names fit. */
	readonly labelsFit: boolean;
	/** The map as drawn: what was opened up, plus the links that come along with it. */
	readonly drawn: GraphModel;
	/** The same, filtered. */
	readonly drawnVisible: GraphModel;
	readonly grouping: RoleGrouping | null;
	/** The "+N" on a node that can still grow. */
	readonly hidden: Map<string, number>;
	readonly rings: Map<string, number>;
	/** The slots for missing parents up the centre's line. */
	readonly slots: ParentSlot[];
	readonly peekNode: GraphNode | null;
	readonly peekGroup: RoleGroup | null;
	/** The peeked node is inside the map's reach. */
	readonly peekWithinReach: boolean;
	/** Expand on the peeked node would add something. */
	readonly peekExpandable: boolean;
	/** A centre linked to nobody, on the explorer route. */
	readonly lonelyCentre: GraphNode | null;
	readonly exportable: boolean;
	readonly exportTitle: string;
	readonly privateCount: number;
	/** The canvas's elements: the drawn map, its groups, and the slots. */
	elements(): ReturnType<typeof toCytoscapeElements>;
	/** What the canvas shows: the filtered map, plus the frames and bundles grouping adds. */
	shownIds(): ReturnType<typeof shownOnCanvas>;
	exportSceneFor(
		choices: Pick<ExportChoices, 'dates' | 'withPrivate'>
	): ReturnType<typeof exportScene>;
	groupLabel(group: RoleGroup): string;
	nameOf(id: string): string;
	/** What the keyboard walk reads out: a slot by what it adds, as the button it acts as. */
	canvasNameOf(id: string): string;
}

/** Called while the explorer initialises; the state's transitions are `explorer-state.ts`, this is what it shows. */
export function explorerView(input: ExplorerViewInput, t: Translate): ExplorerView {
	const { graph, model, centerId, compact, maxRings, mayAddParents } = input;
	const selected = $derived(input.ui().selected);
	const selectionCause = $derived(input.ui().selectionCause);
	const active = $derived(input.ui().active);
	const path = $derived(input.ui().path);
	const switches = $derived(input.ui().switches);
	const dissolved = $derived(input.ui().dissolved);
	const arrangedBy = $derived(input.ui().arrangedBy);

	const edgeLabel = (edge: GraphEdge): string => edgeWords(t, edge);

	function buildFilters(): GraphFilters {
		return graphFiltersFor(active, centerId(), switches);
	}

	// The tree around a person writes roles under the names instead of naming lines (docs/dev/05 §5.8); around a circle the lines keep their names.
	const rolesInstead = $derived(
		arrangedBy === 'tree' &&
			centerId() !== null &&
			graph().nodes.some((n) => n.id === centerId() && n.kind === 'person')
	);
	const roles = $derived.by(() => {
		const centre = centerId();
		return rolesInstead && centre ? rolesTowards(graph(), centre) : null;
	});
	const shortNameOf = (id: string) => {
		const node = graph().nodes.find((n) => n.id === id);
		return node?.shortName ?? node?.label ?? id;
	};
	const roleOf = (id: string): string | undefined => {
		const role = roles?.get(id);
		if (role) return treeRoleWords(t, role);
		const caption = shelf?.get(id);
		return caption ? captionWords(t, caption, shortNameOf) : undefined;
	};

	const visible = $derived(applyFilters(model(), buildFilters()));
	// The tree's rows are generations, which grouping would only pull apart (docs/dev/02 §2.7).
	const groupingOn = $derived(groupingApplies(input.ui()));
	// Who is grouped depends only on the memberships shown; it decides whose links come along.
	const grouped = $derived(
		groupingOn
			? new Set(groupByRole(visible, { innerLinks: switches.innerLinks, dissolved }).groupOf.keys())
			: null
	);
	// Also draws grouped people's links and the tree's family links among those shown, or a tree from one person would be a star (docs/dev/05 §5.8).
	const drawn = $derived.by(() => {
		const opened = model();
		const onMap = () => new Set(opened.nodes.map((n) => n.id));
		if (grouped && grouped.size > 0) {
			return mergeModels(opened, { nodes: [], edges: linksOfGrouped(graph(), onMap(), grouped) });
		}
		if (arrangedBy === 'tree') {
			return mergeModels(opened, { nodes: [], edges: familyLinksAmong(graph(), onMap()) });
		}
		return opened;
	});
	const drawnVisible = $derived(drawn === model() ? visible : applyFilters(drawn, buildFilters()));
	// Who stands on the tree's shelf, placed by the links before any filter, as the layout does.
	const shelved = $derived(
		arrangedBy === 'tree' ? outsideTheFamily(drawnVisible, drawn.edges) : undefined
	);
	// The shelf beneath says who is who too: "Friend of Sandra", a circle's people on the map.
	const shelf = $derived.by(() => {
		const centre = centerId();
		return rolesInstead && centre ? shelfCaptions(graph(), drawnVisible, centre) : null;
	});
	// Derived lines whose entered chain is on the map stay off unless asked for (docs/dev/02 §2.7); read without the selection so selecting moves nobody.
	const leftOff = $derived(
		switches.allKinship ? new Set<string>() : impliedKinshipEdgeIds(drawnVisible)
	);
	const grouping = $derived(
		groupingOn
			? groupByRole(drawnVisible, { innerLinks: switches.innerLinks, dissolved, leftOff })
			: null
	);
	const groupLabel = (g: RoleGroup) =>
		t('graph.group.label', { role: g.role ?? t('circles.noRole'), count: g.memberIds.length });
	// The line to a group needs no count: the group's own name carries it.
	const bundleLabel = (b: EdgeBundle) =>
		b.kind === 'membership' ? '' : t('graph.bundle.count', { count: b.edgeIds.length });
	const elements = () => [
		...toCytoscapeElements(drawn, {
			centerId: centerId() ?? undefined,
			edgeLabel,
			hiddenNeighbours: hidden,
			grouping: grouping ? { grouping, groupLabel, bundleLabel } : undefined,
			roleOf,
			shelved
		}),
		...slotElements(slots, slotName, (slot) =>
			slot.relatives ? t('graph.tree.auntUncleGap') : '+'
		)
	];
	// Line names show only while they fit (docs/dev/05 §5.8), counted without the selection; in the tree around a person the tree's own choice, off on each entry (`tree-view.ts`).
	const labelsSwitch = $derived(labelsSwitchOf(input.ui(), rolesInstead));
	// The lines the tree leaves off are no more drawn than the left-off kinship.
	const treeLeftOff = $derived(
		arrangedBy === 'tree' ? hiddenInTree(drawnVisible, null) : new Set<string>()
	);
	const labelsFit = $derived(
		edgeLabelsFit(
			labelsSwitch,
			linesDrawn(
				drawnVisible.edges,
				grouping ? [leftOff, grouping.tucked, treeLeftOff] : [leftOff, treeLeftOff],
				grouping?.bundles.length ?? 0
			)
		)
	);
	// The selected person's lines are drawn; the tree leaves off lines its bars draw and the shelf's until one end is selected (docs/dev/05 §5.8).
	const implied = $derived.by(() => {
		const left = switches.allKinship
			? new Set<string>()
			: impliedKinshipEdgeIds(drawnVisible, selected);
		if (arrangedBy !== 'tree') return left;
		const onPath = new Set(path?.model.edges.map((e) => e.id) ?? []);
		// Neither the opening centre nor an expand's new centre is a reader's question: their links stay off until somebody is tapped (`tree-view.ts`).
		const asked = selectionAsked(selectionCause) ? selected : null;
		for (const id of hiddenInTree(drawnVisible, asked, onPath)) left.add(id);
		return left;
	});
	// The tree goes out as it is shown, in the tree arrangement only (docs/dev/02 §2.7).
	const exportable = $derived(arrangedBy === 'tree' && drawnVisible.nodes.length > 0);
	const exportTitle = $derived.by(() => {
		const centreId = centerId();
		const centre = centreId ? drawnVisible.nodes.find((n) => n.id === centreId) : undefined;
		return centre
			? t('graph.export.defaultTitle', { name: centre.label })
			: t('graph.export.untitled');
	});
	const exportSceneFor = (choices: Pick<ExportChoices, 'dates' | 'withPrivate'>) =>
		exportScene({
			graph: graph(),
			shown: drawnVisible,
			unfiltered: drawn.edges,
			centerId: centerId(),
			rolesInstead,
			allKinship: switches.allKinship,
			choices,
			t
		});
	// A plus shows over the selected person only, or over everybody while the gaps are asked for.
	const shownIds = () => {
		const shown = shownOnCanvas(drawnVisible, implied, grouping);
		const asking = new Set(selected ? [selected] : []);
		for (const slot of slotsShown(slots, { gaps: switches.gaps, selected: asking })) {
			shown.nodes.add(slot.id);
			const line = slotLine(slot);
			if (line) shown.edges.add(line.id);
		}
		return shown;
	};
	const peekGroup = $derived(
		selected ? (grouping?.groups.find((g) => g.id === selected) ?? null) : null
	);
	const nameOf = (id: string) => model().nodes.find((n) => n.id === id)?.label ?? id;
	/** Spoken only, so a death is a word here, not the dagger. */
	const spokenName = (id: string) =>
		model().nodes.find((n) => n.id === id)?.deceased
			? t('relationships.deceasedName', { name: nameOf(id) })
			: nameOf(id);
	const canvasNameOf = (id: string) => {
		const slot = isParentSlot(id) ? slots.find((s) => s.id === id) : undefined;
		return slot ? t('graph.keyboard.button', { name: slotName(slot) }) : spokenName(id);
	};
	const peekNode = $derived(
		selected ? (model().nodes.find((n) => n.id === selected) ?? null) : null
	);
	// How far each node sits from the centre, so the embedded map stops where it promises to.
	const rings = $derived.by(() => {
		const centre = centerId();
		return centre ? ringsFrom(model(), centre) : new Map<string, number>();
	});
	// Missing-parent and aunt/uncle slots in the tree around a person (docs/dev/02 §2.7); never part of `model`, so no filter, "+N" or path counts them.
	const slots = $derived.by(() => {
		const centre = centerId();
		if (!rolesInstead || !mayAddParents() || !centre) return [];
		const known = (id: string) => canExpand(rings, id, maxRings());
		return [
			...missingParentSlots(graph(), drawnVisible, centre, known),
			...auntUncleSlots(graph(), drawnVisible, known)
		];
	});
	const slotName = (slot: ParentSlot) =>
		t(
			slot.relatives
				? 'graph.tree.addAuntUncle'
				: slot.besideParentId
					? 'graph.tree.addOtherParent'
					: 'graph.tree.addParent',
			{ name: shortNameOf(slot.childId) }
		);
	// Expand is not offered when it would open nothing (docs/dev/02 §2.7).
	const peekWithinReach = $derived(
		peekNode !== null && (centerId() === null || canExpand(rings, peekNode.id, maxRings()))
	);
	// Who an expand would bring in under the current filters, none past the embedded map's last ring (docs/dev/05 §5.8).
	const hidden = $derived(
		hiddenNeighbourCounts(graph(), drawnVisible, {
			filters: buildFilters(),
			expandable: (id) => centerId() === null || canExpand(rings, id, maxRings())
		})
	);
	// Offered exactly when it would add someone or a line under the current filters, including a circle's roles still to draw (docs/dev/02 §2.7).
	const peekHasMore = $derived(
		peekNode !== null && expandWouldAdd(graph(), drawn, peekNode.id, buildFilters())
	);
	const peekExpandable = $derived(peekWithinReach && peekHasMore);
	// The explorer route says why and offers the next step; an embedded map is never drawn for somebody without links.
	const lonelyCentre = $derived.by(() => {
		const centre = centerId();
		return !compact() && centre !== null && !hasLinks(graph(), centre)
			? (graph().nodes.find((n) => n.id === centre) ?? null)
			: null;
	});
	const privateShown = $derived(privateCount(drawnVisible));

	return {
		get rolesInstead() {
			return rolesInstead;
		},
		get labelsSwitch() {
			return labelsSwitch;
		},
		get labelsFit() {
			return labelsFit;
		},
		get drawn() {
			return drawn;
		},
		get drawnVisible() {
			return drawnVisible;
		},
		get grouping() {
			return grouping;
		},
		get hidden() {
			return hidden;
		},
		get rings() {
			return rings;
		},
		get slots() {
			return slots;
		},
		get peekNode() {
			return peekNode;
		},
		get peekGroup() {
			return peekGroup;
		},
		get peekWithinReach() {
			return peekWithinReach;
		},
		get peekExpandable() {
			return peekExpandable;
		},
		get lonelyCentre() {
			return lonelyCentre;
		},
		get exportable() {
			return exportable;
		},
		get exportTitle() {
			return exportTitle;
		},
		get privateCount() {
			return privateShown;
		},
		elements,
		shownIds,
		exportSceneFor,
		groupLabel,
		nameOf,
		canvasNameOf
	};
}
