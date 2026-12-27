import { keptByRecords, mayBeKeptFrom } from './gift-surprise';
import { foldName } from '../immich/match';
import { onlyRecords } from './preview-person';
import type { PreviewContext } from './preview';
import type { Blocked, Effect, PreviewRow, Risk } from './preview-types';
import { momentPeople, newPeopleOf, personOf, rowsOf, type Review } from './review';

// The moment row: whether it is ticked and what it says (docs/dev/02 §2.28.1, §2.28.2).

export const MOMENT_KEY = 'moment';

/** Unticked once every other row corrects or removes something. */
export const momentDefault = (risks: readonly Risk[]): boolean =>
	risks.length === 0 || risks.includes('adds');

/** Photos need the moment, and it is left to the member: Save waits (§2.28.2). */
export const photosUnkept = (rows: readonly PreviewRow[], photos: number): boolean =>
	photos > 0 && rows.some((row) => row.action === 'moment' && !row.ticked && !row.blockedBy);

/** The names still to be settled among those the moment is about. */
const openNames = (review: Review): string[] => [
	...new Set(
		review.sorted.people
			.map((choice) => personOf(review, choice))
			.flatMap((choice) =>
				choice.status === 'open' && !review.noGivers.includes(foldName(choice.said))
					? [choice.said]
					: []
			)
	)
];

/** Why the moment has nobody: a new person it could be about is left out. */
const nobodyYet = (review: Review): Blocked =>
	newPeopleOf(review).some((one) => one.choice.status === 'known' && !one.savable)
		? 'newPerson'
		: 'noPerson';

export function momentRow(
	review: Review,
	changes: readonly PreviewRow[],
	at: PreviewContext
): PreviewRow {
	const { anchorId, subjectIds } = momentPeople(review, at);
	const personIds = [
		...new Set([...(anchorId ? [anchorId] : []), ...at.referenced, ...subjectIds])
	];
	const stated = changes.filter((row) => row.blockedBy !== 'onRecord' && row.blockedBy !== 'gone');
	const kept = stated.filter((row) => row.ticked);
	// With every row left out, what the text states still decides.
	const deciding = kept.length > 0 ? kept : stated;
	const risks = deciding.map((row) => row.risk);
	const recorded = onlyRecords(deciding.map((row) => row.action));
	const why = recorded ? 'onlyRecords' : risks.includes('changes') ? 'onlyChanges' : 'onlyRemovals';
	// The text names the gift, whether or not its row is ticked.
	const frame = { visibility: at.visibility, keepFrom: review.sorted.keepFrom };
	// A record is read from the proposals: a change that says nothing new has no row.
	const surprised = [
		...new Set([
			...rowsOf(review).flatMap((row) => mayBeKeptFrom(row, frame)),
			...review.sorted.proposals.flatMap((one) =>
				keptByRecords(
					{
						...one,
						person: personOf(review, one.person),
						together: (one.together ?? []).map((choice) => personOf(review, choice))
					},
					frame
				)
			)
		])
	];
	const byDefault = !recorded && momentDefault(risks) && surprised.length === 0;
	const held = at.photos > 0 && surprised.length === 0;
	const ticked = held || (review.momentChoice ?? byDefault);
	const open = openNames(review);
	const nobody = personIds.length === 0 ? nobodyYet(review) : null;
	const stands: Effect[] = ticked
		? [{ type: 'keptWith', personIds, open, also: changes.length > 0 }]
		: review.momentChoice === null && surprised.length === 0
			? [{ type: why }]
			: [];
	const shows: Effect[] =
		surprised.length > 0 ? [{ type: 'surpriseRead', personIds: surprised }] : [];
	const effects: Effect[] = nobody
		? nobody === 'noPerson'
			? [{ type: 'noPerson', open: open.length > 0 }]
			: []
		: [...stands, ...shows];
	return {
		key: MOMENT_KEY,
		action: 'moment',
		person: null,
		fields: [],
		effects,
		risk: 'adds',
		ticked,
		locked: held,
		blockedBy: nobody
	};
}
