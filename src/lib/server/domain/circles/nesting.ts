import { phrase } from '../../../i18n/phrase';
import { TranslatableError } from '../../../i18n/translatable';
import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import { CircleGoneError } from './circle-details';
import type { CircleRepository } from './circles';

// The loop check walks the whole nesting, hidden circles included, and names only the moved circle (ADR-125, ADR-126).

/** The stored nesting, hidden circles included; only the loop check reads it, and nothing of it leaves the domain. */
export interface CircleNestingReads {
	parentsInHouseholdOf(viewer: Viewer): Promise<ReadonlyMap<string, string | null>>;
}

export interface CircleNestingDeps {
	circles: Pick<CircleRepository, 'getVisibleTo' | 'setParent'>;
	nesting: CircleNestingReads;
	clock: Clock;
}

/** Putting the circle there would make it its own ancestor. Names only the moved circle. */
export class CircleLoopError extends TranslatableError {
	constructor(name: string) {
		super(phrase('errors.circle.loop', { name }), 'CircleLoopError');
	}
}

/** The chosen parent is not there for this viewer: never visible to them, or deleted meanwhile. */
export class CircleParentGoneError extends TranslatableError {
	constructor() {
		super(phrase('errors.circle.parentNotFound'), 'CircleParentGoneError');
	}
}

/** A checked move: `from` as the viewer sees it (a hidden parent reads as none) and `to`; `from === to` moves nothing. */
export interface CircleMove {
	circleId: string;
	name: string;
	from: string | null;
	to: string | null;
}

/** Whether putting `id` inside `parentId` would make it its own ancestor. */
export function closesLoop(
	id: string,
	parentId: string,
	parentOf: ReadonlyMap<string, string | null>
): boolean {
	const seen = new Set<string>();
	for (let at: string | null = parentId; at !== null; at = parentOf.get(at) ?? null) {
		if (at === id) return true;
		// The stored nesting has no loop; this only keeps a broken one from hanging the walk.
		if (seen.has(at)) return false;
		seen.add(at);
	}
	return false;
}

/** Checks the move under `parentId` (null: on its own) without writing: throws CircleGoneError, CircleParentGoneError or CircleLoopError; the parent the viewer already sees is no move, which keeps a shared circle under a private parent. */
export async function planCircleMove(
	deps: Omit<CircleNestingDeps, 'clock'>,
	viewer: Viewer,
	circleId: string,
	parentId: string | null
): Promise<CircleMove> {
	const subject = await deps.circles.getVisibleTo(viewer, circleId);
	if (!subject) throw new CircleGoneError();
	const parentOf = await deps.nesting.parentsInHouseholdOf(viewer);
	const stored = parentOf.get(circleId) ?? null;
	const from = stored !== null && (await deps.circles.getVisibleTo(viewer, stored)) ? stored : null;
	const move = { circleId, name: subject.name, from, to: parentId };
	if (parentId === from || parentId === null) return move;

	if (!(await deps.circles.getVisibleTo(viewer, parentId))) throw new CircleParentGoneError();
	if (closesLoop(circleId, parentId, parentOf)) throw new CircleLoopError(subject.name);
	return move;
}

/** Write a planned move, if it moves anything. */
export async function applyCircleMove(
	deps: CircleNestingDeps,
	viewer: Viewer,
	move: CircleMove
): Promise<void> {
	if (move.from === move.to) return;
	const moved = await deps.circles.setParent(viewer, move.circleId, move.to, deps.clock.now());
	if (!moved) throw new CircleGoneError();
}

/** Puts `circleId` under `parentId` (null: on its own); its sub-circles move along with it. */
export async function moveCircle(
	deps: CircleNestingDeps,
	viewer: Viewer,
	circleId: string,
	parentId: string | null
): Promise<CircleMove> {
	const move = await planCircleMove(deps, viewer, circleId, parentId);
	await applyCircleMove(deps, viewer, move);
	return move;
}
