import { phrase, type Phrase } from '../i18n/phrase';
import { deriveKinship, variantFor, type KinshipGraph, type KinVariant } from '../kinship/kinship';
import { exclusionFactsFrom } from '../relationships/exclusion-facts';
import { exclusionPhrase } from '../relationships/exclusion-phrases';
import { exclusionFor } from '../relationships/exclusions';
import { GENERATION_TYPE_KEYS } from '../relationships/type-keys';
import type { LifeFacts } from '../relationships/widowed';
import type { Relation } from './reading';
import {
	linksBetween,
	RELATION_TYPES,
	seenFromOther,
	type RecordedTie,
	type WorkedOut
} from './relations';

// What a link said is weighed with (docs/dev/02 §2.28.12), here and not on the server, so whoever the member picks is weighed by the same rules.

/** Every link the member may see and the family it makes; sent once with the answer. */
export interface LinkRecords {
	ties: RecordedTie[];
	graph: KinshipGraph;
}
export const NO_LINKS: LinkRecords = {
	ties: [],
	graph: { people: [], parentEdges: [], siblingEdges: [], partnerEdges: [], storedPairs: [] }
};

const personIn = ({ graph }: LinkRecords, id: string) =>
	graph.people.find((person) => person.id === id);

/** Whether the person is a he or a she; neutral when it is not on record. */
export const variantOf = (records: LinkRecords, id: string): KinVariant =>
	variantFor(personIn(records, id) ?? {});

export function lifeOf(records: LinkRecords, id: string): LifeFacts {
	const { isDeceased = false, deathDate = null } = personIn(records, id) ?? {};
	return { isDeceased, deathDate };
}

/** What Stella works out `b` to be to `a`, and through whom. */
export function workedOutBetween({ graph }: LinkRecords, a: string, b: string): WorkedOut | null {
	const kin = deriveKinship(graph, a).find((one) => one.personId === b);
	return kin ? { term: kin.term, variant: kin.variant, via: kin.via } : null;
}

/** Why today's rules refuse `a` being `relation` to `b`, in place of the link `exceptId` or beside all; asked again by the save. */
export function refusalOf(
	records: LinkRecords,
	relation: Relation,
	[a, b]: readonly [string, string],
	exceptId: string | undefined
): Phrase | null {
	const { typeKey, side, symmetric, category } = RELATION_TYPES[relation];
	const others = linksBetween(records.ties, a, b).filter(
		(link) => link.id !== exceptId && link.typeKey === typeKey
	);
	if (others.some((link) => symmetric || link.side === side))
		return phrase('errors.relationship.duplicate');
	if (others.length > 0 && GENERATION_TYPE_KEYS.includes(typeKey))
		return phrase('errors.relationship.contradiction');
	const own = records.ties.flatMap((tie) =>
		tie.a === a
			? [{ ...tie, otherContactId: tie.b }]
			: tie.b === a
				? [{ ...seenFromOther(tie), otherContactId: tie.a }]
				: []
	);
	const exclusion = exclusionFor(exclusionFactsFrom(records.graph, own, a), {
		...{ subjectId: a, targetId: b, side, type: { key: typeKey, category } },
		...(exceptId && { exceptId })
	});
	return exclusion && exclusionPhrase(exclusion, (id) => personIn(records, id)?.displayName ?? '');
}
