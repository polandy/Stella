import { PARENT_CHILD_TYPE_KEY } from '../../relationships/type-keys';
import { isLooseLine } from '../model/loose-relatives';
import type { GraphEdge } from '../model/types';
import { familyStructure, isPartnerLine, SAME_ROW, type Drop } from './family-structure';
import { LINE_CLEARANCE, type Point, type Route, type SizeOf } from './geometry';
import { MAX_NODE_DIAMETER } from './legibility';
import { dockRise, parentKindOf } from './parent-pairs';
import { laneKey, laneOffsets, type Leg } from './tree-lanes';

// Right-angled family-tree lines (docs/dev/05 §5.8): bars run in the gaps between rows, drops down clear columns.

export const TREE_LINES = {
	/** How far above the row below it a gap's lowest bar runs: clear of the biggest disc. */
	above: MAX_NODE_DIAMETER / 2 + 22,
	/** Between two bars that would otherwise run along each other; the next lane is higher up. */
	lane: 18,
	/** The lanes one gap between rows has room for; more are squeezed into the same room. */
	lanes: 4,
	/** The room left between two bars that end and begin on the same lane. */
	margin: 8
} as const;

interface Plan {
	edge: GraphEdge;
	legs: Leg[];
	points: (yOf: (leg: Leg) => number) => Point[];
	/** Where it leaves the upper of its two people, when not from that person. */
	start?: { at: (yOf: (leg: Leg) => number) => Point; upper: string };
	/** Where it docks on the lower of its two people, when off that person's centre. */
	end?: Point;
	/** A parent's line down one gap to a child: where its kind's stroke may begin instead. */
	bar?: { leg: Leg; drop: number; dock: number; biological: boolean; upper: string };
	/** Lines with one key share their last drop, which only the first of them names. */
	nameKey: string;
	lower: string;
	/** Set where the last drop goes without a name at all. */
	unnamed?: boolean;
}

/** Bends of every family line inside the family, by line id; straight partner bars and lines leaving the family keep their bows. */
export function treeRoutes(
	edges: readonly GraphEdge[],
	positions: ReadonlyMap<string, Point>,
	members: ReadonlySet<string>,
	sizeOf: SizeOf,
	row: number
): Map<string, Route> {
	const { at, sameRow, familyLines, standsBetween, dropOf, dockOf, barsOver } = familyStructure(
		edges,
		positions,
		members,
		sizeOf
	);
	const parents = new Map<string, Set<string>>();
	for (const e of familyLines) {
		if (e.typeKey !== PARENT_CHILD_TYPE_KEY) continue;
		if (!parents.has(e.target)) parents.set(e.target, new Set());
		parents.get(e.target)!.add(e.source);
	}

	const barsOf = (child: string) =>
		new Set([...(parents.get(child) ?? [])].map((parent) => dropOf(parent, child).group));

	/** A column between the gaps below `top` and above `bottom` clear of everybody in between, nearest `prefer`. */
	const clearColumn = (prefer: number, alternative: number, top: number, bottom: number) => {
		const inTheWay = [...positions]
			.filter(([, p]) => p.y > top + SAME_ROW && p.y < bottom - SAME_ROW)
			.map(([id, p]) => ({ x: p.x, reach: sizeOf(id).width / 2 + LINE_CLEARANCE }));
		const clear = (x: number) => inTheWay.every((p) => Math.abs(x - p.x) >= p.reach);
		const candidates = [
			prefer,
			alternative,
			...inTheWay.flatMap((p) => [p.x - p.reach, p.x + p.reach])
		].filter(clear);
		candidates.sort(
			(a, b) =>
				Math.abs(a - prefer) - Math.abs(b - prefer) ||
				Math.abs(a - alternative) - Math.abs(b - alternative) ||
				a - b
		);
		return candidates[0];
	};

	const plans: Plan[] = [];
	for (const edge of familyLines) {
		const [s, t] = [at(edge.source), at(edge.target)];
		if (sameRow(s, t)) {
			if (isLooseLine(edge)) continue;
			if (isPartnerLine(edge) && !standsBetween(s.y, s.x, t.x, [edge.source, edge.target])) {
				continue;
			}
			// Along the bar the two already hang from when they are siblings, since that bar already says so.
			const shared = [...barsOf(edge.source)].find((g) => barsOf(edge.target).has(g));
			const group = shared ?? `line:${edge.id}`;
			const leg: Leg = { channel: s.y - row, group, x1: s.x, x2: t.x, over: true };
			plans.push({
				edge,
				legs: [leg],
				nameKey: edge.id,
				lower: edge.target,
				points: (yOf) => [
					{ x: s.x, y: yOf(leg) },
					{ x: t.x, y: yOf(leg) }
				]
			});
			continue;
		}

		const [upper, lower] = s.y < t.y ? [edge.source, edge.target] : [edge.target, edge.source];
		const [u, l] = [at(upper), at(lower)];
		const fromParent = edge.typeKey === PARENT_CHILD_TYPE_KEY && upper === edge.source;
		const drop: Drop = fromParent ? dropOf(upper, lower) : { group: `line:${edge.id}:top`, x: u.x };
		const start =
			drop.x === u.x || drop.outward ? undefined : { at: () => ({ x: drop.x, y: u.y }), upper };
		const dock = fromParent ? dockOf(upper, lower) : l.x;
		const end = dock === l.x ? undefined : { x: dock, y: l.y - dockRise(dock - l.x) };
		// Several pairs' drops stand too close to name; each one's stroke says its kind.
		const unnamed = fromParent && barsOver(lower) > 1;
		const out = drop.outward ? [{ x: drop.x, y: u.y }] : [];

		if (l.y - u.y < row + SAME_ROW) {
			const leg = { channel: u.y, group: drop.group, x1: drop.x, x2: dock };
			plans.push({
				edge,
				legs: [leg],
				start,
				end,
				nameKey: `${drop.group}|${lower}`,
				lower,
				unnamed,
				points: (yOf) => [...out, { x: drop.x, y: yOf(leg) }, { x: dock, y: yOf(leg) }],
				...(fromParent
					? {
							bar: {
								leg,
								drop: drop.x,
								dock,
								biological: parentKindOf(edge) === 'biological',
								upper
							}
						}
					: {})
			});
			continue;
		}

		const column = clearColumn(l.x, drop.x, u.y, l.y);
		const top = { channel: u.y, group: drop.group, x1: drop.x, x2: column };
		const bottom = { channel: l.y - row, group: `line:${edge.id}:bottom`, x1: column, x2: dock };
		plans.push({
			edge,
			legs: [top, bottom],
			start,
			end,
			nameKey: edge.id,
			lower,
			unnamed,
			points: (yOf) => [
				...out,
				{ x: drop.x, y: yOf(top) },
				{ x: column, y: yOf(top) },
				{ x: column, y: yOf(bottom) },
				{ x: dock, y: yOf(bottom) }
			]
		});
	}
	for (const plan of plans) fromTheBranch(plan, plans);

	const offsetOf = laneOffsets(
		plans.flatMap((p) => p.legs),
		TREE_LINES
	);
	const yOf = (leg: Leg) => leg.channel + row - TREE_LINES.above - offsetOf.get(laneKey(leg))!;

	const routes = new Map<string, Route>();
	const named = new Set<string>();
	for (const plan of plans) {
		const { edge } = plan;
		const nameEnd =
			plan.unnamed || named.has(plan.nameKey)
				? null
				: plan.lower === edge.source
					? ('source' as const)
					: ('target' as const);
		named.add(plan.nameKey);
		const downward = withoutRepeats(plan.points(yOf));
		// The points run from the upper person down; a line travelled upwards takes them reversed.
		const fromUpper =
			at(edge.source).y < at(edge.target).y || sameRow(at(edge.source), at(edge.target));
		const route: Route = { waypoints: fromUpper ? downward : downward.reverse(), nameEnd };
		if (plan.start) {
			if (plan.start.upper === edge.source) route.sourceEnd = plan.start.at(yOf);
			else route.targetEnd = plan.start.at(yOf);
		}
		if (plan.end) {
			if (plan.lower === edge.source) route.sourceEnd = plan.end;
			else route.targetEnd = plan.end;
		}
		routes.set(edge.id, route);
	}
	return routes;
}

/** A non-biological line sharing a bar with biological siblings leaves where it branches off, so only its branch takes its stroke. */
function fromTheBranch(plan: Plan, plans: readonly Plan[]) {
	const bar = plan.bar;
	if (!bar || bar.biological) return;
	const key = laneKey(bar.leg);
	const plain = plans.flatMap((p) =>
		p.bar?.biological && laneKey(p.bar.leg) === key ? [p.bar.drop, p.bar.dock] : []
	);
	if (plain.length === 0) return;
	const branch = Math.min(Math.max(bar.dock, Math.min(...plain)), Math.max(...plain));
	const leg = bar.leg;
	plan.start = { at: (yOf) => ({ x: branch, y: yOf(leg) }), upper: bar.upper };
	plan.points = (yOf) => [
		{ x: branch, y: yOf(leg) },
		{ x: bar.dock, y: yOf(leg) }
	];
}

function withoutRepeats(points: Point[]): Point[] {
	return points.filter((p, i) => i === 0 || p.x !== points[i - 1].x || p.y !== points[i - 1].y);
}
