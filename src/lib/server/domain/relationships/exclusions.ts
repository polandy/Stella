import { TranslatableError } from '../../../i18n/translatable';
import type { Endpoints } from '../../../relationships/endpoints';
import { exclusionFactsFrom, partnershipFactsFrom } from '../../../relationships/exclusion-facts';
import { exclusionPhrase } from '../../../relationships/exclusion-phrases';
import {
	exclusionFor,
	type Exclusion,
	type ExclusionFacts,
	type ExclusionReason
} from '../../../relationships/exclusions';
import type { ParentKind } from '../../../relationships/parent-kinds';
import type { Viewer } from '../../access/visibility';
import type { RelationshipTieReads, RelationshipType } from './relationships';
import type { KinshipGraphReads } from './suggestion-review';

export { exclusionFactsFrom, partnershipFactsFrom };

// The pure rules live in `#lib/relationships/exclusions.js`; the person page gets the same reading, so the picker greys out exactly what is refused.

/** A tie that cannot hold beside the ties already on record (docs/dev/02 §2.4). */
export class RelationshipExcludedError extends TranslatableError {
	/** Which rule refused — a caller reacts to the kind, never to the wording. */
	readonly reason: ExclusionReason;

	constructor(exclusion: Exclusion, nameOf: (contactId: string) => string) {
		super(exclusionPhrase(exclusion, nameOf), 'RelationshipExcludedError');
		this.reason = exclusion.reason;
	}
}

/** The facts, plus the names to word a refusal with — both cut from the one graph read. */
interface ExclusionCheck {
	facts: ExclusionFacts;
	nameOf: (contactId: string) => string;
}

/** The two reads an exclusion check is made of. */
export interface ExclusionSource {
	kinship: KinshipGraphReads;
	ties: RelationshipTieReads;
}

/** What the rules need to judge a claim from `subjectId`'s profile, from the two read models, both scoped to the viewer. */
async function loadExclusionCheck(
	deps: ExclusionSource,
	viewer: Viewer,
	subjectId: string
): Promise<ExclusionCheck> {
	const [graph, ties] = await Promise.all([
		deps.kinship.loadKinshipGraphVisibleTo(viewer),
		deps.ties.listForContactVisibleTo(viewer, subjectId)
	]);
	const names = new Map(graph.people.map((person) => [person.id, person.displayName]));
	return {
		facts: exclusionFactsFrom(graph, ties, subjectId),
		nameOf: (contactId) => names.get(contactId) ?? ''
	};
}

/** The same reading the write is guarded by, for the picker on the person page. */
export async function readExclusionFacts(
	deps: ExclusionSource,
	viewer: Viewer,
	subjectId: string
): Promise<ExclusionFacts> {
	return (await loadExclusionCheck(deps, viewer, subjectId)).facts;
}

/** Refuses a claim the records already rule out, read from the entry's profile, not the stored `from`: a symmetric type is sorted by id, and the wrong end names the link backwards. */
export async function guardExclusions(
	deps: ExclusionSource,
	viewer: Viewer,
	endpoints: Endpoints,
	type: RelationshipType,
	perspectiveContactId: string,
	claim: { exceptId?: string; former?: boolean; parentKind?: ParentKind } = {}
): Promise<void> {
	const fromPerspective = perspectiveContactId === endpoints.fromContactId;
	const targetId = fromPerspective ? endpoints.toContactId : endpoints.fromContactId;
	const { facts, nameOf } = await loadExclusionCheck(deps, viewer, perspectiveContactId);
	const exclusion = exclusionFor(facts, {
		subjectId: perspectiveContactId,
		targetId,
		type: { key: type.key, category: type.category },
		side: fromPerspective ? 'forward' : 'reverse',
		exceptId: claim.exceptId,
		former: claim.former,
		parentKind: claim.parentKind
	});
	if (exclusion) {
		throw new RelationshipExcludedError(exclusion, nameOf);
	}
}
