import { isDirected, type Relation } from './types';

/** The ends of a claim, with the names the interface needs to phrase it. */
export interface NamedClaim {
	relation: Relation;
	fromId: string;
	toId: string;
	fromName: string;
	toName: string;
}

/** Every claim about one person, in the order the engine returned them. */
export interface SubjectGroup<T extends NamedClaim> {
	subjectId: string;
	subjectName: string;
	suggestions: T[];
}

/** A parent claim is about the child; a sibling claim is filed under the end the rule named first. */
const subjectOf = (claim: NamedClaim): [string, string] =>
	isDirected(claim.relation) ? [claim.toId, claim.toName] : [claim.fromId, claim.fromName];

/** Groups claims by the person they are about, keeping the engine's order within and between. */
export function groupBySubject<T extends NamedClaim>(claims: readonly T[]): SubjectGroup<T>[] {
	const groups = new Map<string, SubjectGroup<T>>();
	for (const claim of claims) {
		const [subjectId, subjectName] = subjectOf(claim);
		const group = groups.get(subjectId);
		if (group) group.suggestions.push(claim);
		else groups.set(subjectId, { subjectId, subjectName, suggestions: [claim] });
	}
	return [...groups.values()];
}
