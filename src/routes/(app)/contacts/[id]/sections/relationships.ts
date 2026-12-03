import { personMap } from '#lib/graph/model/person-map.js';
import { RELATE_AS_PARAM } from '#lib/people/sections.js';
import { canAddRelationshipTo } from '#lib/server/access/visibility.js';
import type { Translate } from '#lib/i18n/translate.js';
import { circleNamesIn, declinedBy, withReasonsSaid } from '../person-view';
import type { SectionInput } from './input';

/** Who they belong with: links, what is inferred, the map and what the picker offers. */
export async function relationshipsSection(
	{ read, ctx, viewer, person, contact }: SectionInput,
	request: { url: URL; reviewOpen: boolean; proposeFor: string | null },
	t: Translate
) {
	return {
		relationships: read.family.ties,
		// How each of them is worded, so the card can say *daughter* rather than *Child* (docs/dev/05 §5.5).
		tieWording: read.family.tieWording,
		// Inferred, never stored (docs/dev/02 §2.4.1); shown apart from the entered links.
		derivedKin: read.family.kinship.derived,
		// Links implied by the ones just added — one, or a whole batch — offered for a confirmation each.
		proposals: withReasonsSaid(read.family.kinship.proposals, t),
		proposeFor: request.proposeFor,
		// On demand (docs/dev/02 §2.4.1): no rule runs until somebody presses the control.
		review: {
			open: request.reviewOpen,
			suggestions: withReasonsSaid(read.family.reviewed, t),
			memberNames: declinedBy(read.family.reviewed, ctx.nameOfAuthor)
		},
		// What the household's records rule out (docs/dev/02 §2.4), so the picker greys an entry out with the reason instead of a refused save.
		exclusionFacts: read.family.exclusionFacts,
		/** The person's own slice of the visible graph, for the map on their page (docs/dev/05 §5.5). */
		graph: await personMap(read.family.graph, contact.id),
		relationshipTypes: read.relationshipTypes,
		// `?relate=<id>` pre-selects a person in the relationship form (the stream's link hint, §2.22.1).
		relateTo: request.url.searchParams.get('relate'),
		// `?as=<choice>` presets its type — the family tree's slot for a missing parent (§2.7).
		relateAs: request.url.searchParams.get(RELATE_AS_PARAM),
		// The map's slots for missing parents add a relationship, so only for who may (§2.7).
		mayAddRelationships: canAddRelationshipTo(viewer, person),
		circleNames: circleNamesIn(read.family.graph)
	};
}
