import { TranslatableError } from '../../../i18n/translatable';
import { phrase, type Phrase } from '../../../i18n/phrase';
import type { KinshipGraph } from '../../../kinship/kinship';
import type { Endpoints } from '../../../relationships/endpoints';
import {
	exclusionFor,
	MAX_PARENTS,
	type Exclusion,
	type ExclusionFacts,
	type ExclusionReason,
	type RomanticPair
} from '../../../relationships/exclusions';
import { relationshipRowLabel } from '../../../relationships/labels';
import type { ParentKind } from '../../../relationships/parent-kinds';
import type { Viewer } from '../../access/visibility';
import type { RelationshipTieReads, RelationshipType, RelationshipView } from './relationships';
import type { KinshipGraphReads } from './suggestion-review';

// The pure rules live in `#lib/relationships/exclusions.js`; the person page gets the same reading, so the picker greys out exactly what is refused.

/** `alreadyRomantic` names the link in the way, from the subject's side: the person's name alone reads as a claim about the refused tie. */
type NameOf = (contactId: string) => string;

const PHRASE_FOR_REASON: Record<ExclusionReason, (e: Exclusion, nameOf: NameOf) => Phrase> = {
	alreadyRomantic: (exclusion, nameOf) => {
		const name = nameOf(exclusion.personId);
		const tie = exclusion.tie;
		if (!tie) return phrase('errors.relationship.alreadyRomantic', { name });
		return (t) => t('errors.relationship.alreadyTied', { tie: relationshipRowLabel(t, tie), name });
	},
	// Both people: naming only the partner reads as being about whoever's page the sentence arrives on.
	romanticTaken: (exclusion, nameOf) =>
		phrase('errors.relationship.romanticTaken', {
			name: nameOf(exclusion.personId),
			partner: exclusion.partnerId ? nameOf(exclusion.partnerId) : ''
		}),
	parentsComplete: (exclusion, nameOf) =>
		phrase(
			exclusion.parentKind === 'adoptive'
				? 'errors.relationship.adoptiveParentsComplete'
				: 'errors.relationship.parentsComplete',
			{ name: nameOf(exclusion.personId), max: MAX_PARENTS }
		)
};

/** A tie that cannot hold beside the ties already on record (docs/dev/02 §2.4). */
export class RelationshipExcludedError extends TranslatableError {
	/** Which rule refused — a caller reacts to the kind, never to the wording. */
	readonly reason: ExclusionReason;

	constructor(exclusion: Exclusion, nameOf: (contactId: string) => string) {
		super(PHRASE_FOR_REASON[exclusion.reason](exclusion, nameOf), 'RelationshipExcludedError');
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

/** The graph's partnerships as the rules tell them apart: holding, ended by a death, or former and left out. */
export function partnershipFactsFrom(
	graph: Pick<KinshipGraph, 'people' | 'partnerEdges'>
): Pick<ExclusionFacts, 'romanticPairs' | 'widowedPairs' | 'deceasedIds'> {
	const pairs = (widowed: boolean): RomanticPair[] =>
		graph.partnerEdges
			.filter((edge) => !edge.former && (edge.widowed ?? false) === widowed)
			.map((edge) => ({
				a: edge.a,
				b: edge.b,
				sinceDate: edge.sinceDate ?? null,
				...(widowed ? { endDay: edge.endDay ?? null } : {})
			}));
	return {
		romanticPairs: pairs(false),
		widowedPairs: pairs(true),
		deceasedIds: graph.people.filter((person) => person.isDeceased).map((person) => person.id)
	};
}

/** The facts out of an already-read graph and ties; only partnerships still holding count, so a former or widowed marriage never blocks the next. */
export function exclusionFactsFrom(
	graph: KinshipGraph,
	ties: readonly RelationshipView[],
	subjectId: string
): ExclusionFacts {
	return {
		subjectBirthDate: graph.people.find((person) => person.id === subjectId)?.birthDate ?? null,
		subjectTies: ties.map((tie) => ({
			relationshipId: tie.id,
			otherContactId: tie.otherContactId,
			category: tie.category,
			// Carried so a refusal can name its link in the words that row reads in on this profile.
			typeKey: tie.typeKey,
			side: tie.side,
			label: tie.label
		})),
		...partnershipFactsFrom(graph),
		parentEdges: graph.parentEdges.map((edge) => ({
			parentId: edge.parentId,
			childId: edge.childId,
			kind: edge.kind
		}))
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
