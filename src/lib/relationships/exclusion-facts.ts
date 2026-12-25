import type { KinshipGraph } from '../kinship/kinship';
import type { ExclusionFacts, RomanticPair, SubjectTie } from './exclusions';

// What `exclusions.ts` judges by, read out of the kinship graph and one person's ties, for the server and the browser alike.

/** A tie as its own person sees it. */
export interface OwnTie extends Omit<SubjectTie, 'relationshipId'> {
	id: string;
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
	ties: readonly OwnTie[],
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
			...(edge.kind && { kind: edge.kind })
		}))
	};
}
