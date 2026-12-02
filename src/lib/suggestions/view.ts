import type { KinshipGraph } from '#lib/kinship/kinship.js';
import { indexDismissals, pairKey, type AnswerTo, type Dismissal } from './claims';
import type { PrimaryLink } from './types';

// Indexed once so every rule asks the same question the same way; scoped to one viewer, so a suggestion can never name someone hidden (docs/dev/04 ADR-055).

/** The graph as the rules read it: the edges as given, plus the questions they ask of them. */
export interface SuggestionView extends KinshipGraph {
	/** The people recorded as this person's parents. */
	parentsOf(personId: string): ReadonlySet<string>;
	/** The people this person is recorded as a parent of. */
	childrenOf(personId: string): ReadonlySet<string>;
	/** Siblings entered as such or implied by a shared parent. */
	siblingsOf(personId: string): ReadonlySet<string>;
	/** Whether linked in any way; a stored pair is never suggested again. */
	isLinked(x: string, y: string): boolean;
	/** This person's display name, falling back to the id so a sentence is never empty. */
	nameOf(personId: string): string;
	/** Whether this person is in the view at all — and so may be named in a suggestion. */
	has(personId: string): boolean;
	/** The subject's links plus their siblings', since "my sister's father is my father" is a claim no link of mine mentions. */
	primaryLinksAround(personId: string): PrimaryLink[];
	/** Every primary link this viewer may see, in `primaryLinksAround`'s order. */
	allPrimaryLinks(): PrimaryLink[];
	/** The household's answer to this claim, or null while it stands unanswered (§6.4). */
	answerTo: AnswerTo;
}

const EMPTY: ReadonlySet<string> = new Set();

/** Adds `value` to the set at `key`, creating it on first use. Never links a person to self. */
function link(map: Map<string, Set<string>>, key: string, value: string): void {
	if (key === value) return;
	const set = map.get(key);
	if (set) set.add(value);
	else map.set(key, new Set([value]));
}

/** Links touching `people` (null means everyone), parents before siblings before partners, so every run agrees. */
function primaryLinksTouching(
	graph: KinshipGraph,
	people: ReadonlySet<string> | null
): PrimaryLink[] {
	const touches = (...ends: string[]) => people === null || ends.some((end) => people.has(end));
	const found: PrimaryLink[] = [];
	for (const { parentId, childId } of graph.parentEdges) {
		if (touches(parentId, childId)) {
			found.push({ kind: 'parent', fromId: parentId, toId: childId });
		}
	}
	for (const [kind, edges] of [
		['sibling', graph.siblingEdges],
		['partner', graph.partnerEdges]
	] as const) {
		for (const { a, b } of edges) {
			if (touches(a, b)) found.push({ kind, fromId: a, toId: b });
		}
	}
	return found;
}

/** Indexes one viewer's graph into the view the rules read. */
export function buildView(
	graph: KinshipGraph,
	dismissals: readonly Dismissal[] = []
): SuggestionView {
	const parents = new Map<string, Set<string>>();
	const children = new Map<string, Set<string>>();
	const siblings = new Map<string, Set<string>>();
	const names = new Map(graph.people.map((person) => [person.id, person.displayName]));
	const linked = new Set<string>();

	for (const { parentId, childId } of graph.parentEdges) {
		link(parents, childId, parentId);
		link(children, parentId, childId);
		linked.add(pairKey(parentId, childId));
	}
	for (const { a, b } of graph.siblingEdges) {
		link(siblings, a, b);
		link(siblings, b, a);
	}
	for (const { a, b } of [...graph.siblingEdges, ...graph.partnerEdges, ...graph.storedPairs]) {
		linked.add(pairKey(a, b));
	}
	// Sharing a parent makes siblings just as surely as an entered link does.
	for (const brood of children.values()) {
		for (const one of brood) for (const other of brood) link(siblings, one, other);
	}

	const answerTo = indexDismissals(dismissals);

	return {
		...graph,
		parentsOf: (personId) => parents.get(personId) ?? EMPTY,
		childrenOf: (personId) => children.get(personId) ?? EMPTY,
		siblingsOf: (personId) => siblings.get(personId) ?? EMPTY,
		isLinked: (x, y) => linked.has(pairKey(x, y)),
		nameOf: (personId) => names.get(personId) ?? personId,
		has: (personId) => names.has(personId),
		primaryLinksAround: (personId) =>
			primaryLinksTouching(graph, new Set([personId, ...(siblings.get(personId) ?? EMPTY)])),
		allPrimaryLinks: () => primaryLinksTouching(graph, null),
		answerTo
	};
}
