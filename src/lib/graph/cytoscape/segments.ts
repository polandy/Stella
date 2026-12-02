import type { Point, Route } from '../layout/geometry';

// Cytoscape places a bend by weight along the centre line and distance toward its left normal (-dy, dx).

/** What a routed edge carries for the stylesheet to read. */
export interface Segments {
	weights: number[];
	distances: number[];
	/** Where the line leaves its source: a fixed offset, or Cytoscape's rule for the border. */
	sourceEndpoint: string;
	targetEndpoint: string;
}

/** The upper end stops short of the name under that person; the lower end meets the disc. */
const BELOW_THE_NAME = 'outside-to-node-or-label';
const AT_THE_DISC = 'outside-to-node';

export function segmentsOf(route: Route, source: Point, target: Point): Segments {
	const along = { x: target.x - source.x, y: target.y - source.y };
	const squared = along.x * along.x + along.y * along.y;
	const length = Math.sqrt(squared);
	const weights = route.waypoints.map(
		(p) => ((p.x - source.x) * along.x + (p.y - source.y) * along.y) / squared
	);
	const distances = route.waypoints.map(
		(p) => ((p.x - source.x) * -along.y + (p.y - source.y) * along.x) / length
	);
	// Equal heights — a line over the top of a row — leaves upwards from both ends.
	const sourceIsUpper = source.y < target.y;
	const targetIsUpper = target.y < source.y;
	return {
		weights,
		distances,
		sourceEndpoint: route.sourceEnd
			? offset(route.sourceEnd, source)
			: sourceIsUpper
				? BELOW_THE_NAME
				: AT_THE_DISC,
		targetEndpoint: route.targetEnd
			? offset(route.targetEnd, target)
			: targetIsUpper
				? BELOW_THE_NAME
				: AT_THE_DISC
	};
}

/** A point as Cytoscape's endpoint offset from the centre of the node it belongs to. */
function offset(point: Point, node: Point): string {
	return `${point.x - node.x}px ${point.y - node.y}px`;
}
