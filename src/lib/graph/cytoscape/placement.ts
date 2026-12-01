// Where an expand's newcomers first appear: fanned into their anchor's open side, nobody else moved (docs/dev/05 §5.8).

/** A position on the canvas, in the renderer's model coordinates. */
export interface Point {
	x: number;
	y: number;
}

/** An undirected tie between two node ids; only the ends matter for placement. */
export interface Link {
	source: string;
	target: string;
}

/** Where a newcomer ends up, and the person it travels out from to get there. */
export interface Placement {
	at: Point;
	from: Point;
}

/** The widest a row of a fan may open around its anchor; more people start another row. */
const MAX_FAN = Math.PI;
/** How far beside the map a newcomer with no tie to it is set down, in edge lengths. */
const DETACHED_OFFSET = 2;
/** How far a crowded fan moves out per try, in edge lengths. */
const PUSH_STEP = 0.5;
/** A fan that is still not clear after this many tries is set down where the last one ended. */
const MAX_PUSHES = 60;
/** Rounding slack for "at least one edge length away". */
const TOLERANCE = 1e-9;

/** Positions for `newcomers` only, each one edge length clear of everyone placed; unattached ones go beside the map. */
export function placeNewcomers(
	placed: ReadonlyMap<string, Point>,
	newcomers: readonly string[],
	links: readonly Link[],
	spacing: number
): Map<string, Placement> {
	const neighbours = new Map<string, string[]>();
	const tie = (from: string, to: string) => {
		const list = neighbours.get(from);
		if (list) list.push(to);
		else neighbours.set(from, [to]);
	};
	for (const link of links) {
		if (link.source === link.target) continue;
		tie(link.source, link.target);
		tie(link.target, link.source);
	}

	const positions = new Map(placed);
	const result = new Map<string, Placement>();
	const centre = centroid([...placed.values()]);
	let pending = newcomers.filter((id) => !placed.has(id));

	while (pending.length > 0) {
		const byAnchor = new Map<string, string[]>();
		for (const id of pending) {
			const anchor = neighbours.get(id)?.find((n) => positions.has(n));
			if (anchor === undefined) continue;
			const group = byAnchor.get(anchor);
			if (group) group.push(id);
			else byAnchor.set(anchor, [id]);
		}

		if (byAnchor.size === 0) {
			// Nobody left has a tie to the map: start an island beside it and grow from there.
			const [first] = pending;
			const point = besideMap([...positions.values()], centre, spacing);
			positions.set(first, point);
			result.set(first, { at: point, from: point });
			pending = pending.slice(1);
			continue;
		}

		for (const [anchorId, group] of byAnchor) {
			const anchor = positions.get(anchorId)!;
			const taken = (neighbours.get(anchorId) ?? [])
				.filter((n) => positions.has(n))
				.map((n) => positions.get(n)!);
			const heading = openSide(anchor, taken, centre);
			clearFan(anchor, heading, group.length, spacing, [...positions.values()]).forEach(
				(point, i) => {
					positions.set(group[i], point);
					result.set(group[i], { at: point, from: anchor });
				}
			);
		}
		pending = pending.filter((id) => !positions.has(id));
	}
	return result;
}

function centroid(points: Point[]): Point {
	if (points.length === 0) return { x: 0, y: 0 };
	const sum = points.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
	return { x: sum.x / points.length, y: sum.y / points.length };
}

/** The middle of the widest gap around `anchor`; opens to the right with nothing to steer by. */
function openSide(anchor: Point, taken: Point[], centre: Point): number {
	const toward = [...taken, centre]
		.filter((p) => Math.hypot(p.x - anchor.x, p.y - anchor.y) > Number.EPSILON)
		.map((p) => Math.atan2(p.y - anchor.y, p.x - anchor.x))
		.sort((a, b) => a - b);
	if (toward.length === 0) return 0;

	let widest = 0;
	let heading = 0;
	for (let i = 0; i < toward.length; i++) {
		const from = toward[i];
		const to = i + 1 < toward.length ? toward[i + 1] : toward[0] + 2 * Math.PI;
		if (to - from > widest) {
			widest = to - from;
			heading = from + widest / 2;
		}
	}
	return heading;
}

/** `count` points in rows around `anchor`, each no wider than {@link MAX_FAN}, inner rows first. */
function fan(
	anchor: Point,
	heading: number,
	count: number,
	spacing: number,
	radius: number
): Point[] {
	const points: Point[] = [];
	for (let row = 0; points.length < count; row++) {
		const rowRadius = radius + row * spacing;
		// The angle at which two points on this row stand exactly one edge length apart.
		const step = 2 * Math.asin(Math.min(1, spacing / (2 * rowRadius)));
		const capacity = Math.floor(MAX_FAN / step + TOLERANCE) + 1;
		const inRow = Math.min(capacity, count - points.length);
		const start = heading - ((inRow - 1) * step) / 2;
		for (let i = 0; i < inRow; i++) {
			points.push({
				x: anchor.x + rowRadius * Math.cos(start + i * step),
				y: anchor.y + rowRadius * Math.sin(start + i * step)
			});
		}
	}
	return points;
}

/** The nearest {@link fan} one edge length clear of `occupied`, moving out step by step. */
function clearFan(
	anchor: Point,
	heading: number,
	count: number,
	spacing: number,
	occupied: Point[]
): Point[] {
	const isClear = (point: Point) =>
		occupied.every((o) => Math.hypot(point.x - o.x, point.y - o.y) >= spacing - TOLERANCE);
	let points = fan(anchor, heading, count, spacing, spacing);
	for (let push = 1; push <= MAX_PUSHES && !points.every(isClear); push++) {
		points = fan(anchor, heading, count, spacing, spacing + push * PUSH_STEP * spacing);
	}
	return points;
}

/** A spot right of everything already placed, level with the centre of the map. */
function besideMap(points: Point[], centre: Point, spacing: number): Point {
	const right = points.length === 0 ? centre.x : Math.max(...points.map((p) => p.x));
	return { x: right + DETACHED_OFFSET * spacing, y: centre.y };
}
