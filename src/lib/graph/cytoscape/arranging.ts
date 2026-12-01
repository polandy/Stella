import type { Core, EdgeSingular, NodeSingular } from 'cytoscape';
import { spreadCoincident } from '../layout/geometry';
import type { Spacing } from '../layout/density';
import { packGroups } from '../layout/group-blocks';
import { peopleOn, sizeOf } from './canvas-nodes';
import type { Framing } from './framing';
import type { Motion } from './motion';
import type { Placement, Point } from './placement';
import { TUCKED_CLASS } from './canvas-classes';

/** A line a bundle stands for is aimed this many edge lengths long. */
const TUCKED_EDGE_FACTOR = 2;
/** Slow enough to follow each person to their new place. */
const TIDY_GLIDE_DURATION = 1200;
const GLIDE_EASING = 'ease-in-out-cubic';

/** Worked out in one go, then glided into like any other arrangement. */
function forceLayout({ edgeLength, repulsion }: Spacing) {
	return {
		name: 'cose',
		animate: false,
		randomize: false, // start from current positions
		fit: false,
		nodeRepulsion: () => repulsion,
		// A tucked line ties its member at a longer reach, so the group's block stands clear (docs/dev/02 §2.7).
		idealEdgeLength: (edge: EdgeSingular) =>
			edge.hasClass(TUCKED_CLASS) ? TUCKED_EDGE_FACTOR * edgeLength : edgeLength,
		nodeDimensionsIncludeLabels: true
	};
}

function presetLayout(glide: boolean, placeOf: (node: NodeSingular) => Point) {
	return {
		name: 'preset',
		positions: placeOf,
		animate: glide,
		animationDuration: TIDY_GLIDE_DURATION,
		animationEasing: GLIDE_EASING,
		fit: false
	};
}

export interface ArrangingDeps {
	motion: Motion;
	framing: Framing;
	spacing: () => Spacing;
	/** How long newcomers take to travel out, in milliseconds; 0 sets them down at once. */
	duration: number;
}

export interface Arranging {
	/** Where the force layout would put everyone, without moving anyone yet. */
	forcePositions(): Map<string, Point>;
	/** Moves the map to `positions` and frames it below the toolbar; `focusIds` are framed first. */
	glideTo(
		positions: ReadonlyMap<string, Point>,
		glide: boolean,
		focusIds?: ReadonlySet<string>
	): void;
	/** Newcomers travel out from the person they were opened from to their places. */
	bringIn(placements: Map<string, Placement>): void;
}

export function arrangeOn(
	cy: Core,
	{ motion, framing, spacing, duration }: ArrangingDeps
): Arranging {
	return {
		forcePositions() {
			const before = new Map(cy.nodes().map((n) => [n.id(), { ...n.position() }] as const));
			// People on one spot — everyone, on a first load — would be pushed apart at random.
			const start = spreadCoincident(
				new Map(peopleOn(cy).map((n) => [n.id(), { ...n.position() }] as const)),
				spacing().edgeLength
			);
			cy.batch(() => peopleOn(cy).forEach((n) => void n.position(start.get(n.id())!)));
			cy.layout(forceLayout(spacing()) as Parameters<Core['layout']>[0]).run();
			// Frames left out: one stands wherever its members do, and is no one to step out of it.
			const after = new Map(peopleOn(cy).map((n) => [n.id(), { ...n.position() }] as const));
			cy.batch(() => peopleOn(cy).forEach((n) => void n.position(before.get(n.id())!)));
			// A group stands as one block where its members came to rest (docs/dev/02 §2.7).
			const groups = cy
				.nodes()
				.filter((n) => n.isParent())
				.map((frame) => (frame as NodeSingular).children().map((n) => n.id()));
			return packGroups(after, groups, (id) => sizeOf(cy.$id(id)));
		},

		// At once under reduced motion or with nothing to glide from.
		glideTo(positions, glide, focusIds) {
			const placeOf = (node: NodeSingular) => positions.get(node.id()) ?? { ...node.position() };
			const view = framing.frame(placeOf, focusIds);
			cy.layout(presetLayout(glide, placeOf) as Parameters<Core['layout']>[0]).run();
			if (!view) return;
			framing.framed();
			if (!glide) {
				cy.viewport(view);
				return;
			}
			motion.whileMoving((complete) =>
				cy.animate(view, { duration: TIDY_GLIDE_DURATION, easing: GLIDE_EASING, complete })
			);
		},

		// Their places are already clear of everyone, so nobody else moves.
		bringIn(placements) {
			// Half an edge length around each centre covers the node and the name drawn under it.
			framing.reveal(
				[...placements.values()].map((p) => p.at),
				spacing().edgeLength / 2
			);
			if (duration === 0) return;
			for (const [id, { at }] of placements) {
				motion.whileMoving((complete) =>
					cy.$id(id).animate({ position: at }, { duration, complete })
				);
			}
		}
	};
}
