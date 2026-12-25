import type { RoleTerm } from './roles';
import { FORMER_RELATIONSHIP_STATUS, WIDOWED_READING, type TieStatus } from './status';

// The People card's ties grouped by entered category, family first, folded once photos would be pushed away (docs/dev/05 §5.5).

/** The card's groups, in the order it shows them. */
const PEOPLE_GROUPS = ['family', 'social', 'professional', 'other'] as const;
export type PeopleGroup = (typeof PEOPLE_GROUPS)[number];

/** A partner counts as family, so a one-person group does not spend a heading. */
export function peopleGroupOf(category: string): PeopleGroup {
	if (category === 'romantic' || category === 'family') return 'family';
	if (category === 'social' || category === 'professional') return category;
	return 'other';
}

/** The couple's roles, listed once for those that hold and then again for the widowed ones. */
const COUPLE_ROLES: readonly RoleTerm[] = ['spouse', 'partner'];

/** Closer ties first; unranked roles keep their order after the ranked ones. */
const ROLE_ORDER: readonly RoleTerm[] = [
	...COUPLE_ROLES,
	...COUPLE_ROLES,
	'parent',
	'step-parent',
	'child',
	'step-child',
	'sibling',
	'half-sibling',
	'step-sibling',
	'foster-sibling',
	'grandparent',
	'grandchild',
	'great-grandparent',
	'great-grandchild',
	'aunt-uncle',
	'niece-nephew',
	'cousin',
	'parent-in-law',
	'child-in-law',
	'sibling-in-law'
];
const rankOf = ({ role, reading }: Groupable) => {
	const from = reading === WIDOWED_READING ? COUPLE_ROLES.length : 0;
	const at = role === null ? -1 : ROLE_ORDER.indexOf(role, from);
	return at === -1 ? ROLE_ORDER.length : at;
};

/** What a row needs to be grouped: its tie's category and the far end's role. */
interface Groupable {
	category: string;
	role: RoleTerm | null;
	/** `former` goes last in its group; `widowed` right after a current partner. */
	reading?: TieStatus;
}

export interface PeopleGroupRows<T> {
	group: PeopleGroup;
	rows: T[];
	/** Everybody in the group, folded away or not: what its heading counts. */
	total: number;
}

/** The ties in their groups, groups nobody is in left out. */
export function groupPeople<T extends Groupable>(rows: readonly T[]): PeopleGroupRows<T>[] {
	const ordered = rows
		.map((row, index) => ({ row, index }))
		.sort(
			(a, b) =>
				Number(a.row.reading === FORMER_RELATIONSHIP_STATUS) -
					Number(b.row.reading === FORMER_RELATIONSHIP_STATUS) ||
				rankOf(a.row) - rankOf(b.row) ||
				a.index - b.index
		)
		.map(({ row }) => row);
	return PEOPLE_GROUPS.map((group) => {
		const inGroup = ordered.filter((row) => peopleGroupOf(row.category) === group);
		return { group, rows: inGroup, total: inGroup.length };
	}).filter((group) => group.total > 0);
}

/** How many people a folded card shows (two rows of three, three of two on a phone). */
export const SHOWN_WHEN_FOLDED = 6;

/** The worked-out relatives (docs/dev/02 §2.4.1) as one more group on the fold's collapsed line. */
export const WORKED_OUT = 'derived';

/** A group the fold hides whole, and how many people are in it. */
export interface HiddenGroup {
	group: PeopleGroup | typeof WORKED_OUT;
	count: number;
}

export interface FoldedPeople<T> {
	/** The entered people shown, in their groups; a group nobody is left shown in is dropped. */
	groups: PeopleGroupRows<T>[];
	/** How many worked-out relatives are shown: all of them, or none while the card folds. */
	workedOutShown: number;
	/** Everybody folded away, entered or worked out: what *Show N more* counts. */
	hidden: number;
	/** The groups folded away whole, worked-out block last: the fold's collapsed line. */
	hiddenGroups: HiddenGroup[];
}

/** Folds only when that hides two or more. */
function folds(entered: number, workedOut: number, expanded: boolean): boolean {
	return !expanded && Math.max(0, entered - SHOWN_WHEN_FOLDED) + workedOut >= 2;
}

/** Worked-out relatives take no folded place, so an inference never pushes an entry behind the fold. */
export function foldPeople<T>(
	groups: readonly PeopleGroupRows<T>[],
	workedOut: number,
	expanded: boolean
): FoldedPeople<T> {
	const entered = groups.reduce((sum, group) => sum + group.rows.length, 0);
	if (!folds(entered, workedOut, expanded)) {
		return { groups: [...groups], workedOutShown: workedOut, hidden: 0, hiddenGroups: [] };
	}
	let room = SHOWN_WHEN_FOLDED;
	const shown: PeopleGroupRows<T>[] = [];
	const hiddenGroups: HiddenGroup[] = [];
	for (const group of groups) {
		if (room === 0) {
			hiddenGroups.push({ group: group.group, count: group.total });
			continue;
		}
		shown.push({ ...group, rows: group.rows.slice(0, room) });
		room -= Math.min(room, group.rows.length);
	}
	if (workedOut > 0) hiddenGroups.push({ group: WORKED_OUT, count: workedOut });
	return {
		groups: shown,
		workedOutShown: 0,
		hidden: Math.max(0, entered - SHOWN_WHEN_FOLDED) + workedOut,
		hiddenGroups
	};
}

/** How many of the worked-out relatives the card shows — `foldPeople`'s count, without the rows. */
export function workedOutShown(entered: number, workedOut: number, expanded: boolean): number {
	return folds(entered, workedOut, expanded) ? 0 : workedOut;
}
