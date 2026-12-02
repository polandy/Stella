/** A position on the canvas, in the renderer's model coordinates. */
export interface Point {
	x: number;
	y: number;
}

/** How much room a node takes on the canvas, its name included, in model units. */
export interface Size {
	width: number;
	height: number;
}

/** The room each node takes; an arrangement asks rather than assuming one width for all. */
export type SizeOf = (id: string) => Size;

/** The room a person with a short name takes, for when nobody has measured the nodes. */
export const DEFAULT_NODE_SIZE: Size = { width: 110, height: 70 };

/** Asks nothing of a renderer: every node the default size. */
export const defaultSizeOf: SizeOf = () => DEFAULT_NODE_SIZE;

/** How much room a bent line keeps from a node it goes around. */
export const LINE_CLEARANCE = 12;

/** A line between two nodes; only its ends matter to the geometry. */
export interface Line {
	id: string;
	source: string;
	target: string;
}

/** Where every node goes and which lines bow around someone in their way; bow is positive toward the left normal (-dy, dx). */
export interface Arrangement {
	positions: Map<string, Point>;
	bows: Map<string, number>;
	/** Lines drawn as a run of straight pieces instead; a line is never both routed and bowed. */
	routes?: Map<string, Route>;
	/** Lines drawn dotted: in the family tree, a cousin's or an in-law's along the row. */
	dottedLines?: Set<string>;
	/** The shelf of people outside the family, when there is one. */
	outsideFamily?: Shelf;
	/** Gaps in the tree's bars where another line crosses them (`tree-bridges.ts`). */
	bridges?: Bridge[];
}

/** A gap in a bar where a line crosses it: at `at`, the lines in `over` run on through. */
export interface Bridge {
	at: Point;
	over: string[];
}

/** Where the shelf outside the family begins (its top left corner), and how wide the family is. */
export interface Shelf extends Point {
	width: number;
}

/** A line drawn as straight pieces through `waypoints`, leaving at `sourceEnd` and arriving at `targetEnd` when given. */
export interface Route {
	waypoints: Point[];
	/** Which end's last drop carries the name, or null where another line already names it. */
	nameEnd: 'source' | 'target' | null;
	sourceEnd?: Point;
	targetEnd?: Point;
}

/** Rows of `ids` within `width`, as few and as even as possible, so no last row holds one straggler. */
export function shelve(
	ids: readonly string[],
	origin: Point,
	width: number,
	sizeOf: SizeOf,
	gap: number,
	rowGap: number
): Map<string, Point> {
	const rowsAt = (limit: number) => {
		const rows: string[][] = [];
		let cursor = 0;
		for (const id of ids) {
			const size = sizeOf(id).width;
			if (rows.length === 0 || (cursor > 0 && cursor + size > limit)) {
				rows.push([]);
				cursor = 0;
			}
			rows[rows.length - 1].push(id);
			cursor += size + gap;
		}
		return rows;
	};
	const fewest = rowsAt(width).length;
	// The narrowest limit that still needs no more rows than the full width does.
	let [low, high] = [Math.max(0, ...ids.map((id) => sizeOf(id).width)), Math.max(width, 0)];
	for (let step = 0; step < 32 && high - low > 1; step++) {
		const middle = (low + high) / 2;
		if (rowsAt(middle).length <= fewest) high = middle;
		else low = middle;
	}

	const positions = new Map<string, Point>();
	let top = origin.y;
	for (const row of rowsAt(high)) {
		let cursor = 0;
		let rowHeight = 0;
		for (const id of row) {
			const size = sizeOf(id);
			positions.set(id, { x: origin.x + cursor + size.width / 2, y: top + size.height / 2 });
			cursor += size.width + gap;
			rowHeight = Math.max(rowHeight, size.height);
		}
		top += rowHeight + rowGap;
	}
	return positions;
}

/** Lines that would pass through a node, each with a bow clearing them; the bow is twice the room, as a bezier's middle strays half. */
export function bowsAround(
	positions: ReadonlyMap<string, Point>,
	lines: readonly Line[],
	sizeOf: SizeOf,
	clearance: number
): Map<string, number> {
	const bows = new Map<string, number>();
	for (const line of lines) {
		const from = positions.get(line.source);
		const to = positions.get(line.target);
		if (!from || !to || line.source === line.target) continue;
		const length = Math.hypot(to.x - from.x, to.y - from.y);
		if (length === 0) continue;
		const along = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
		const normal = { x: -along.y, y: along.x };

		// How far the middle of the line has to move to each side to clear everyone on it.
		let towardsNormal = 0;
		let awayFromNormal = 0;
		for (const [id, point] of positions) {
			if (id === line.source || id === line.target) continue;
			const offset = { x: point.x - from.x, y: point.y - from.y };
			const projection = offset.x * along.x + offset.y * along.y;
			if (projection <= 0 || projection >= length) continue;
			const side = offset.x * normal.x + offset.y * normal.y;
			const size = sizeOf(id);
			const reach = Math.max(size.width, size.height) / 2 + clearance;
			if (Math.abs(side) >= reach) continue;
			towardsNormal = Math.max(towardsNormal, side + reach);
			awayFromNormal = Math.max(awayFromNormal, reach - side);
		}
		if (towardsNormal === 0 && awayFromNormal === 0) continue;
		bows.set(line.id, towardsNormal <= awayFromNormal ? 2 * towardsNormal : -2 * awayFromNormal);
	}
	return bows;
}

/** The golden angle: each next point on the spiral turns this far, so none line up. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Sets apart everyone sharing a spot on a sunflower spiral, by id, so the force layout has no random tie to break. */
export function spreadCoincident(
	positions: ReadonlyMap<string, Point>,
	spacing: number
): Map<string, Point> {
	const bySpot = new Map<string, string[]>();
	for (const [id, { x, y }] of positions) {
		const spot = `${x},${y}`;
		bySpot.set(spot, [...(bySpot.get(spot) ?? []), id]);
	}
	const spread = new Map(positions);
	for (const ids of bySpot.values()) {
		if (ids.length < 2) continue;
		const centre = positions.get(ids[0])!;
		[...ids].sort().forEach((id, k) => {
			const radius = spacing * Math.sqrt(k);
			spread.set(id, {
				x: centre.x + radius * Math.cos(k * GOLDEN_ANGLE),
				y: centre.y + radius * Math.sin(k * GOLDEN_ANGLE)
			});
		});
	}
	return spread;
}

/** Who stands in the family: everyone above the shelf, or everyone without one. */
export function familyIn({
	positions,
	outsideFamily
}: Pick<Arrangement, 'positions' | 'outsideFamily'>): Set<string> {
	return new Set(
		[...positions].filter(([, at]) => !outsideFamily || at.y < outsideFamily.y).map(([id]) => id)
	);
}
