import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import { CircleGoneError, readCircleDetails } from './circle-details';
import type { CircleDetailsInput, CircleRepository } from './circles';
import {
	applyCircleMove,
	planCircleMove,
	type CircleMove,
	type CircleNestingDeps
} from './nesting';

// Visibility is not editable here: making a shared circle private would hide its memberships and photos from the household. Nothing is written to the stream.

export interface UpdateCircleDeps {
	circles: Pick<CircleRepository, 'update' | 'getVisibleTo'> & CircleNestingDeps['circles'];
	nesting: CircleNestingDeps['nesting'];
	clock: Clock;
}

/** What the edit form posts: the details, and the parent when it offers one (null: none). */
export interface UpdateCircleInput extends CircleDetailsInput {
	parentId?: string | null;
}

/** Checks everything before writing; an unseen or deleted circle answers `CircleGoneError`. Answers the move when a parent was sent (from === to: it stayed), else null. */
export async function updateCircle(
	deps: UpdateCircleDeps,
	viewer: Viewer,
	circleId: string,
	input: UpdateCircleInput
): Promise<CircleMove | null> {
	const details = readCircleDetails(input);
	const move =
		input.parentId === undefined
			? null
			: await planCircleMove(deps, viewer, circleId, input.parentId);
	const updated = await deps.circles.update(viewer, circleId, details, deps.clock.now());
	if (!updated) throw new CircleGoneError();
	if (move) await applyCircleMove(deps, viewer, move);
	return move;
}

/** Gives a circle another name and keeps everything else it says about itself; an unseen circle answers `CircleGoneError`. */
export async function renameCircle(
	deps: UpdateCircleDeps,
	viewer: Viewer,
	circleId: string,
	name: string
): Promise<void> {
	const circle = await deps.circles.getVisibleTo(viewer, circleId);
	if (!circle) throw new CircleGoneError();
	const { description, kind, color, startDate, endDate } = circle;
	await updateCircle(deps, viewer, circleId, {
		name,
		description,
		kind,
		color,
		startDate,
		endDate
	});
}
