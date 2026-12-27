import { foldName } from '../immich/match';
import { newCircleRef } from './memberships';
import type { Proposal, UnknownGroup } from './proposals';
import type { Review, ReviewRow } from './review';
import { fieldKey } from './review-records';
import { NOBODY_ID } from './settle-added';

// A join of a circle nobody has waits for the row that makes it (docs/dev/02 §2.28.16).

/** The name a circle to make has now: the member's correction, else what was said. */
const circleNameOf = (review: Review, { key, text }: Proposal) =>
	(review.edits[fieldKey(key, 'circle')] ?? text).trim();

/** The folded names of the unknown circles the member tapped *Create it* on. */
function namesCreated(review: Review): Set<string> {
	const joins = review.sorted.proposals.filter((one) => review.created.includes(one.key));
	return new Set(joins.map((one) => foldName(one.text)));
}

/** An unknown circle to join waits for the row that makes it, said or asked for; without one it is only a note. */
export function withCircleRows(review: Review): Proposal[] {
	const { proposals } = review.sorted;
	const created = namesCreated(review);
	// One row makes a circle, however many join it.
	const makers = new Map<string, { maker: Proposal; shown: boolean }>();
	for (const one of proposals) {
		const name = foldName(one.text);
		if (one.kind === 'circleCreate' && !makers.has(name))
			makers.set(name, { maker: one, shown: true });
	}
	return proposals.flatMap((one): Proposal[] => {
		if (one.kind !== 'circleJoin' || one.groups?.length) return [one];
		const name = foldName(one.text);
		if (!makers.has(name) && created.has(name))
			makers.set(name, { maker: makeFor(one), shown: false });
		const made = makers.get(name);
		if (!made) return [];
		const first = !made.shown;
		made.shown = true;
		const circle = circleNameOf(review, made.maker);
		const group = { id: newCircleRef(circle), name: circle, members: [] };
		return [
			...(first ? [made.maker] : []),
			{ ...one, groups: [group], circleFrom: made.maker.key }
		];
	});
}

/** The unknown-circle lines still to show: none for a circle a row now makes. */
export function unknownLines(review: Review): UnknownGroup[] {
	const created = namesCreated(review);
	return (review.sorted.unknown ?? []).filter(
		(line) => line.kind !== 'circle' || line.key === undefined || !created.has(foldName(line.name))
	);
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
