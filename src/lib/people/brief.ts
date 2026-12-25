// A person's brief (docs/dev/02 §2.2.5); rows arrive already read through the access layer, nothing here widens what a reader may see.

import type { KinTerm, KinVariant } from '../kinship/kinship';
import { otherEndRole, type RoleTerm } from '../relationships/roles';
import { FORMER_RELATIONSHIP_STATUS, type TieStatus } from '../relationships/status';
import { estimatedAge } from '../dates/partial-date';
import { ageOn } from './identity-card';

/** How many of the latest moments and touchpoints the brief shows. */
export const LATELY_COUNT = 3;

/** A stored tie of the person's, read from their side, as far as the brief needs it. */
export interface BriefTie {
	otherContactId: string;
	otherDisplayName: string;
	typeKey: string;
	side: 'forward' | 'reverse';
	reading: TieStatus;
	otherIsDeceased?: boolean;
}

/** A relative the kinship engine worked out (docs/dev/02 §2.4.1). */
export interface BriefKin {
	personId: string;
	displayName: string;
	term: KinTerm;
	variant: KinVariant;
	deceased?: boolean;
}

/** A birthday among the household's dates: an entered one, or one read off the profile. */
export interface BirthdaySource {
	contactId: string;
	kind: string;
	date: string;
	/** True for the profile's birth date, which an entered birthday overrides (docs/dev/02 §2.13). */
	derived: boolean;
	isDeceased: boolean;
}

/** A birth year somebody only estimated (docs/dev/03 §3.4), which names no birthday. */
export interface BirthEstimate {
	contactId: string;
	year: string;
	isDeceased: boolean;
}

/** Who belongs to the person, closest first: the couple, then the children. */
export type FamilyRole = 'spouse' | 'partner' | 'child' | 'step-child';

const ROLE_RANK: Record<FamilyRole, number> = { spouse: 0, partner: 1, child: 2, 'step-child': 2 };
const isFamilyRole = (role: RoleTerm | null): role is FamilyRole =>
	role !== null && Object.hasOwn(ROLE_RANK, role);

export interface FamilyMember {
	id: string;
	name: string;
	role: FamilyRole;
	variant: KinVariant;
	/** Whole years today; null without a known birth year, or once they have died. */
	age: number | null;
	/** The age comes from an estimated birth year, so it reads *about 34*. */
	ageEstimated: boolean;
	deceased: boolean;
}

/** Partner and children with ages, a kinship stepchild included; a former partnership is left out, a widowed one kept, a double tie named once by the closer word. */
export function closeFamily(
	input: {
		ties: readonly BriefTie[];
		tieWording: Readonly<Record<string, KinVariant>>;
		derivedKin: readonly BriefKin[];
		birthdays: readonly BirthdaySource[];
		birthEstimates: readonly BirthEstimate[];
	},
	today: string
): FamilyMember[] {
	type Named = Omit<FamilyMember, 'age' | 'ageEstimated'>;
	const named = new Map<string, Named>();
	const add = (member: Named) => {
		const known = named.get(member.id);
		if (!known || ROLE_RANK[member.role] < ROLE_RANK[known.role]) named.set(member.id, member);
	};
	for (const tie of input.ties) {
		const role = otherEndRole(tie);
		if (!isFamilyRole(role) || tie.reading === FORMER_RELATIONSHIP_STATUS) continue;
		add({
			id: tie.otherContactId,
			name: tie.otherDisplayName,
			role,
			variant: input.tieWording[tie.otherContactId] ?? 'neutral',
			deceased: tie.otherIsDeceased ?? false
		});
	}
	for (const kin of input.derivedKin) {
		if (kin.term !== 'step-child') continue;
		add({
			id: kin.personId,
			name: kin.displayName,
			role: kin.term,
			variant: kin.variant,
			deceased: kin.deceased ?? false
		});
	}

	const members = [...named.values()].map((member): FamilyMember => {
		const birth = birthdayOf(input.birthdays, member.id);
		const estimate = input.birthEstimates.find((e) => e.contactId === member.id);
		const deceased = member.deceased || (birth?.isDeceased ?? estimate?.isDeceased ?? false);
		const age = birth && !deceased ? ageOn(birth.date, today) : null;
		// A birthday with a year wins over the estimate, as on the person's page (docs/dev/02 §2.13).
		const guessed =
			age === null && estimate && !deceased ? estimatedAge(estimate.year, today) : null;
		return { ...member, age: age ?? guessed, ageEstimated: guessed !== null, deceased };
	});
	return members.sort(
		(a, b) =>
			ROLE_RANK[a.role] - ROLE_RANK[b.role] ||
			// Oldest first; an unknown age after every known one.
			(b.age ?? -1) - (a.age ?? -1) ||
			a.name.localeCompare(b.name)
	);
}

/** An entered birthday wins over the profile's, as everywhere else (docs/dev/02 §2.13). */
function birthdayOf(sources: readonly BirthdaySource[], contactId: string) {
	const theirs = sources.filter((s) => s.contactId === contactId && s.kind === 'birthday');
	return theirs.find((s) => !s.derived) ?? theirs[0] ?? null;
}

/** The nearest date ahead of the person or their family; `ahead` is nearest first. */
export function nextDateAmong<D extends { contactId: string }>(
	ahead: readonly D[],
	contactIds: readonly string[]
): D | null {
	const ids = new Set(contactIds);
	return ahead.find((date) => ids.has(date.contactId)) ?? null;
}

/** What each block's rows are; the edge decides their shape, the brief only picks and orders. */
export interface BriefRows {
	next: unknown;
	home: unknown;
	note: { isPinned: boolean };
	moment: { kind: string };
	todo: unknown;
	idea: { state: string };
}

/** Everything the brief is made of, as read for the person. */
export interface BriefParts<R extends BriefRows> {
	next: R['next'] | null;
	family: readonly FamilyMember[];
	homes: readonly R['home'][];
	notes: readonly R['note'][];
	/** The story, newest first: moments, touchpoints, gifts and ticked to-dos (docs/dev/02 §2.23). */
	story: readonly R['moment'][];
	/** Open to-dos, in the order the person page shows them. */
	todos: readonly R['todo'][];
	gifts: readonly R['idea'][];
	met: string | null;
}

export type BriefBlock<R extends BriefRows> =
	| { kind: 'next'; date: R['next'] }
	| { kind: 'family'; members: readonly FamilyMember[]; homes: readonly R['home'][] }
	| { kind: 'notes'; notes: R['note'][] }
	| { kind: 'lately'; items: R['moment'][] }
	| { kind: 'todos'; todos: readonly R['todo'][] }
	| { kind: 'gifts'; ideas: R['idea'][] }
	| { kind: 'met'; line: string };

/** The blocks in doorstep order; an empty block is left out, never shown as an empty heading. */
export function briefBlocks<R extends BriefRows>(parts: BriefParts<R>): BriefBlock<R>[] {
	const notes = parts.notes.filter((note) => note.isPinned);
	const lately = parts.story
		.filter((item) => item.kind === 'journal' || item.kind === 'interaction')
		.slice(0, LATELY_COUNT);
	const ideas = parts.gifts.filter((gift) => gift.state === 'idea');

	const blocks: (BriefBlock<R> | null)[] = [
		parts.next === null ? null : { kind: 'next', date: parts.next },
		parts.family.length + parts.homes.length === 0
			? null
			: { kind: 'family', members: parts.family, homes: parts.homes },
		notes.length === 0 ? null : { kind: 'notes', notes },
		lately.length === 0 ? null : { kind: 'lately', items: lately },
		parts.todos.length === 0 ? null : { kind: 'todos', todos: parts.todos },
		ideas.length === 0 ? null : { kind: 'gifts', ideas },
		parts.met === null ? null : { kind: 'met', line: parts.met }
	];
	return blocks.filter((block) => block !== null);
}
