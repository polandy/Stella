import { PARENT_CHILD_TYPE_KEY } from '../../relationships/type-keys';
import type { Point } from '../layout/geometry';
import { isCousinLine, looseAnchor, looseRelatives, looseVia } from './loose-relatives';
import type { GraphEdge, GraphModel } from './types';

// Slots for parents nobody entered, up the centre's line only; a slot never enters the model, only the tree's layout and drawing (docs/dev/05 §5.8).

/** How many generations up from the centre may have a gap offered: centre, parents, grandparents. */
const LINE_DEPTH = 3;

const SLOT_PREFIX = 'slot:parent-of:';
const AUNT_UNCLE_PREFIX = 'slot:aunt-uncle-of:';

/** The place of a parent nobody entered. */
export interface ParentSlot {
	/** Stands in for the parent on the canvas; `isParentSlot` tells it from anybody. */
	id: string;
	/** Whose parent is missing. */
	childId: string;
	/** The one parent on record, whose partner the slot asks for; absent when there is none. */
	besideParentId?: string;
	/** For an aunt or uncle: the cousins they would be the parent of; `childId` is the first. */
	relatives?: string[];
}

/** Whether a node id is a slot rather than somebody. */
export function isParentSlot(id: string): boolean {
	return id.startsWith(SLOT_PREFIX) || id.startsWith(AUNT_UNCLE_PREFIX);
}

function parentsIn(model: GraphModel, childId: string): string[] {
	return model.edges
		.filter(
			(e) =>
				e.kind === 'relationship' &&
				e.typeKey === PARENT_CHILD_TYPE_KEY &&
				e.target === childId &&
				e.source !== childId
		)
		.map((e) => e.source);
}

/** Slots up the centre's line; `parentsKnown` marks whose parents `graph` holds, since a grandparent's own lie past a page's two hops. */
export function missingParentSlots(
	graph: GraphModel,
	onMap: GraphModel,
	centerId: string,
	parentsKnown: (id: string) => boolean = () => true
): ParentSlot[] {
	const shown = new Set(onMap.nodes.filter((n) => n.kind === 'person').map((n) => n.id));
	if (!shown.has(centerId)) return [];
	const slots: ParentSlot[] = [];
	const seen = new Set<string>();
	let generation = [centerId];
	for (let depth = 0; depth < LINE_DEPTH && generation.length > 0; depth++) {
		const next: string[] = [];
		for (const childId of generation) {
			if (seen.has(childId) || !parentsKnown(childId)) continue;
			seen.add(childId);
			const parents = [...new Set(parentsIn(graph, childId))];
			const onIt = parents.filter((p) => shown.has(p));
			if (parents.length === 0) slots.push({ id: SLOT_PREFIX + childId, childId });
			else if (parents.length === 1 && onIt.length === 1)
				slots.push({ id: SLOT_PREFIX + childId, childId, besideParentId: onIt[0] });
			next.push(...onIt);
		}
		generation = next;
	}
	return slots;
}

/** One aunt-or-uncle slot per group of loose cousins with no parent on record, grouped by whose cousins and through whom. */
export function auntUncleSlots(
	graph: GraphModel,
	onMap: GraphModel,
	parentsKnown: (id: string) => boolean = () => true
): ParentSlot[] {
	const shown = new Set(onMap.nodes.filter((n) => n.kind === 'person').map((n) => n.id));
	const loose = looseRelatives(shown, onMap.edges);
	const groups = new Map<string, string[]>();
	for (const id of loose) {
		if (!parentsKnown(id) || parentsIn(graph, id).length > 0) continue;
		if (!onMap.edges.some((e) => (e.source === id || e.target === id) && isCousinLine(e))) continue;
		const anchor = looseAnchor(id, onMap.edges, shown, loose);
		if (!anchor) continue;
		const via = looseVia(id, onMap.edges, shown);
		const key = via ? `${anchor}:${via}` : anchor;
		groups.set(key, [...(groups.get(key) ?? []), id]);
	}
	return [...groups].map(([key, relatives]) => ({
		id: AUNT_UNCLE_PREFIX + key,
		childId: relatives[0]!,
		relatives
	}));
}

/** A slot's disc: smaller than anybody's, a button rather than a person. */
export const SLOT_DIAMETER = 22;
/** How far over the top of the child's disc the slot's centre stands. */
const SLOT_RISE = 30;

/** The one line a slot is tied in by: the short one down to the child; none over a group. */
export function slotLine(slot: ParentSlot): GraphEdge | undefined {
	if (slot.relatives) return undefined;
	return {
		id: `${slot.id}:line`,
		source: slot.id,
		target: slot.childId,
		kind: 'relationship',
		category: 'family',
		typeKey: PARENT_CHILD_TYPE_KEY
	};
}

/** Each slot's place: just over its child, or the middle of its group, so it takes no room in the tree. */
export function slotPlaces(
	slots: readonly ParentSlot[],
	places: ReadonlyMap<string, Point>,
	discOf: (id: string) => number
): Map<string, Point> {
	const placed = new Map<string, Point>();
	for (const slot of slots) {
		const under = (slot.relatives ?? [slot.childId]).filter((id) => places.has(id));
		if (under.length === 0) continue;
		const x = under.reduce((sum, id) => sum + places.get(id)!.x, 0) / under.length;
		const top = Math.min(...under.map((id) => places.get(id)!.y - discOf(id) / 2));
		placed.set(slot.id, { x, y: top - SLOT_RISE });
	}
	return placed;
}

/** The slots that show: the selected people's, or every one while the gaps are asked for. */
export function slotsShown(
	slots: readonly ParentSlot[],
	{ gaps, selected }: { gaps: boolean; selected: ReadonlySet<string> }
): ParentSlot[] {
	return gaps
		? [...slots]
		: slots.filter((s) => (s.relatives ?? [s.childId]).some((id) => selected.has(id)));
}
