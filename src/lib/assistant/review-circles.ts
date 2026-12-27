import { foldName } from '../immich/match';
import { newCircleRef } from './memberships';
import type { Proposal } from './proposals';
import type { Review, ReviewRow } from './review';
import { fieldKey } from './review-records';
import { NOBODY_ID } from './settle-added';

// A join of a circle nobody has waits for the row that makes it (docs/dev/02 §2.28.16).

/** The name a circle to make has now: the member's correction, else what was said. */
const circleNameOf = (review: Review, { key, text }: Proposal) =>
	(review.edits[fieldKey(key, 'circle')] ?? text).trim();

/** An unknown circle to join waits for the row that makes it, said or asked for; without one it is only a note. */
export function withCircleRows(review: Review): Proposal[] {
	const { proposals } = review.sorted;
	const saidMake = (join: Proposal) =>
		proposals.find(
			(one) => one.kind === 'circleCreate' && foldName(one.text) === foldName(join.text)
		);
	return proposals.flatMap((one): Proposal[] => {
		if (one.kind !== 'circleJoin' || one.groups?.length) return [one];
		const said = saidMake(one);
		const maker = said ?? (review.created.includes(one.key) ? makeFor(one) : undefined);
		if (!maker) return [];
		const name = circleNameOf(review, maker);
		const group = { id: newCircleRef(name), name, members: [] };
		return [...(said ? [] : [maker]), { ...one, groups: [group], circleFrom: maker.key }];
	});
}

/** The row *Create it* adds: nobody's, named like the circle the member wants to join. */
const makeFor = (join: Proposal): Proposal => ({
	...join,
	kind: 'circleCreate',
	key: `${join.key}.circle`,
	person: { status: 'known', id: NOBODY_ID },
	groups: []
});

/** A join whose circle is made by a row that is not saved cannot be saved either. */
export const waitingForCircles = (rows: ReviewRow[]): ReviewRow[] =>
	rows.map((row) => {
		if (!row.circleFrom) return row;
		const maker = rows.find((one) => one.key === row.circleFrom);
		const lacksCircle = !maker?.ticked || !maker.savable;
		return { ...row, lacksCircle, savable: row.savable && !lacksCircle };
	});
