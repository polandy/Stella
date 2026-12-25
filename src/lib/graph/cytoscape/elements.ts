import { avatarAccent, initials } from '../../people/avatar';
import { thumbnailUrl } from '../../media/urls';
import type { EdgeBundle, RoleGroup, RoleGrouping } from '../model/role-groups';
import { nodeDiameter, SHELF_NODE_DIAMETER } from '../layout/legibility';
import { withDagger } from '../dagger';
import { HAS_MORE_CLASS, SLOT_CLASS, SLOT_WORDED_CLASS, TUCKED_CLASS } from './canvas-classes';
import { SLOT_DIAMETER, slotLine, type ParentSlot } from '../model/missing-parents';
import type { GraphEdge, GraphModel } from '../model/types';

// GraphModel → Cytoscape elements; pure, so it tests without loading Cytoscape (docs/dev/04 §4.11).

/** The accent a circle node wears; people take the same accent as their avatar (docs/dev/05 §5.10). */
const CIRCLE_ACCENT = 'lavender';

/** Minimal Cytoscape element shape (avoids importing the library into pure code/tests). */
export interface CyElement {
	group: 'nodes' | 'edges';
	data: Record<string, unknown>;
	classes: string;
}

export interface ElementOptions {
	centerId?: string;
	/** How an edge is worded; the caller translates built-in types (docs/dev/02 §2.19). */
	edgeLabel?: (edge: GraphEdge) => string;
	/** How many people expanding a node would bring in; such a node wears a "+N" badge. */
	hiddenNeighbours?: ReadonlyMap<string, number>;
	/** The circles grouped by role (docs/dev/02 §2.7), and how a group and a bundle are named. */
	grouping?: {
		grouping: RoleGrouping;
		groupLabel: (group: RoleGroup) => string;
		bundleLabel: (bundle: EdgeBundle) => string;
	};
	/** Who each person is to the centre, translated; the family tree writes it under the name. */
	roleOf?: (nodeId: string) => string | undefined;
	/** Names without the dagger, for the printed tree. */
	plainNames?: boolean;
	/** Who stands on the family tree's shelf, outside the family: they take the smaller disc. */
	shelved?: ReadonlySet<string>;
}

export function toCytoscapeElements(model: GraphModel, options: ElementOptions = {}): CyElement[] {
	const present = new Set(model.nodes.map((n) => n.id));

	// degree drives node size (docs/dev/05 §5.8), counting only edges we will actually draw
	const degree = new Map<string, number>();
	for (const e of model.edges) {
		if (!present.has(e.source) || !present.has(e.target)) continue;
		degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
		degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
	}

	const nodes: CyElement[] = model.nodes.map((n) => {
		const classes = [n.kind === 'circle' ? 'circle' : 'person'];
		if (n.id === options.centerId) classes.push('center');
		if (n.deceased) classes.push('deceased');
		const parent = options.grouping?.grouping.groupOf.get(n.id);
		const photo = n.kind === 'person' && n.avatarPhotoId ? thumbnailUrl(n.avatarPhotoId) : null;
		if (photo) classes.push('has-photo');
		const more = options.hiddenNeighbours?.get(n.id) ?? 0;
		if (more > 0) classes.push(HAS_MORE_CLASS);
		return {
			group: 'nodes',
			data: {
				id: n.id,
				label: n.deceased && !options.plainNames ? withDagger(n.label) : n.label,
				initials: initials(n.label),
				kind: n.kind,
				accent: n.kind === 'circle' ? CIRCLE_ACCENT : avatarAccent(n.id),
				degree: degree.get(n.id) ?? 0,
				size: options.shelved?.has(n.id)
					? SHELF_NODE_DIAMETER
					: nodeDiameter(degree.get(n.id) ?? 0),
				more,
				// Always set, so a role a node no longer has is cleared rather than left behind.
				role: options.roleOf?.(n.id) ?? '',
				...(photo ? { photo } : {}),
				...(parent ? { parent } : {})
			},
			classes: classes.join(' ')
		};
	});

	const edges: CyElement[] = model.edges
		.filter((e) => present.has(e.source) && present.has(e.target))
		.map((e) => ({
			group: 'edges',
			data: {
				id: e.id,
				source: e.source,
				target: e.target,
				kind: e.kind,
				category: e.category ?? '',
				label: options.edgeLabel ? options.edgeLabel(e) : (e.label ?? ''),
				directed: e.directed ? 1 : 0,
				...(e.parentKind ? { parentKind: e.parentKind } : {})
			},
			classes: [
				e.derived ? 'derived' : '',
				e.former ? 'former' : '',
				options.grouping?.grouping.tucked.has(e.id) ? TUCKED_CLASS : ''
			]
				.filter(Boolean)
				.join(' ')
		}));

	if (!options.grouping) return [...nodes, ...edges];
	const { grouping, groupLabel, bundleLabel } = options.grouping;
	// A group is a frame its members stand in (a compound node), so it goes in before them.
	const groups: CyElement[] = grouping.groups.map((g) => ({
		group: 'nodes',
		data: { id: g.id, label: groupLabel(g), kind: 'group' },
		classes: 'role-group'
	}));
	const bundles: CyElement[] = grouping.bundles.map((b) => ({
		group: 'edges',
		data: {
			id: b.id,
			source: b.source,
			target: b.target,
			kind: b.kind,
			category: b.category ?? '',
			label: bundleLabel(b),
			count: b.edgeIds.length,
			directed: 0
		},
		classes: 'bundle'
	}));
	return [...groups, ...nodes, ...edges, ...bundles];
}

/** Slots for missing parents (docs/dev/05 §5.8): `name` is what tapping adds, `caption` what is drawn. */
export function slotElements(
	slots: readonly ParentSlot[],
	name: (slot: ParentSlot) => string,
	caption: (slot: ParentSlot) => string = () => '+'
): CyElement[] {
	return slots.flatMap((slot): CyElement[] => {
		const line = slotLine(slot);
		const node: CyElement = {
			group: 'nodes',
			data: {
				id: slot.id,
				label: caption(slot),
				name: name(slot),
				kind: 'slot',
				size: SLOT_DIAMETER
			},
			classes: slot.relatives ? `${SLOT_CLASS} ${SLOT_WORDED_CLASS}` : SLOT_CLASS
		};
		if (!line) return [node];
		return [
			node,
			{
				group: 'edges',
				data: { id: line.id, source: line.source, target: line.target, kind: 'slot', label: '' },
				classes: SLOT_CLASS
			}
		];
	});
}
