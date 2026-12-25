// Exactly two stored states, no unset one; here rather than in the domain because a component cannot import from `#lib/server`.

export const RELATIONSHIP_STATUSES = ['current', 'former'] as const;

export type RelationshipStatus = (typeof RELATIONSHIP_STATUSES)[number];

/** The status that stops a link from being reasoned over — kinship derives nothing through it. */
export const FORMER_RELATIONSHIP_STATUS: RelationshipStatus = 'former';

/** What a link is worth as soon as it exists, and what an unanswered status form means. */
export const CURRENT_RELATIONSHIP_STATUS: RelationshipStatus = 'current';

/** What a partnership reads as once a death ended it (`widowed.ts`); a reading, never stored. */
export const WIDOWED_READING = 'widowed';

/** What a tie reads as: its stored status, or widowed. */
export type TieStatus = RelationshipStatus | typeof WIDOWED_READING;
