import type { OwnPersonReads } from './idea-on-person';
import type { KinshipGraphReads } from '../relationships/suggestion-review';

/** An in-memory `OwnPersonReads`; `ownPeople` maps a person's id to the member whose own it is. */
export function fakeOwnPeople(ownPeople: Map<string, string> = new Map()): OwnPersonReads {
	return {
		async memberWhoseOwnPerson(_householdId, contactId) {
			return ownPeople.get(contactId) ?? null;
		},
		async membersOwnPeople() {
			return [...ownPeople].map(([contactId, memberId]) => ({ memberId, contactId }));
		}
	};
}

/** An in-memory `KinshipGraphReads` holding only the given parent links. */
export function fakeKinship(
	parentEdges: { parentId: string; childId: string }[] = []
): KinshipGraphReads {
	return {
		async loadKinshipGraphVisibleTo() {
			return { people: [], parentEdges, siblingEdges: [], partnerEdges: [], storedPairs: [] };
		}
	};
}
