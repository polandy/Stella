// The kinds of row the assistant proposes, and what each group of them is (docs/dev/02 §2.28.2).

/** What the model may propose, each onto a command that already exists (§2.28.2). */
export const ITEM_KINDS = ['note', 'gift', 'todo', 'date', 'plan', 'birthday', 'school'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/** Changes to the person itself, shown and sent as `person-facts.ts` and `contact-values.ts` work them out. */
export const PERSON_CHANGE_KINDS = ['name', 'contact', 'contactRemove', 'death'] as const;
export type PersonChangeKind = (typeof PERSON_CHANGE_KINDS)[number];
export const isPersonChange = (kind: ProposalKind): kind is PersonChangeKind =>
	PERSON_CHANGE_KINDS.some((one) => one === kind);

/** Changes to a link between two people, a circle or a tag (`relation-change.ts`, `memberships.ts`). */
const LINK_KINDS = ['link', 'linkEnd', 'linkRemove'] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
const MEMBERSHIP_KINDS = ['circleJoin', 'circleLeave', 'tagAdd', 'tagRemove'] as const;
export type MembershipKind = (typeof MEMBERSHIP_KINDS)[number];
export type RelatedKind = LinkKind | MembershipKind;
/** Changes to a record already there: marked bought, given or done, or removed (`record-change.ts`). */
const RECORD_CHANGE_KINDS = [
	'giftBought',
	'giftGiven',
	'giftRemove',
	'todoDone',
	'todoRemove',
	'planDone',
	'planRemove',
	'noteRemove',
	'dateRemove'
] as const;
export type RecordChangeKind = (typeof RECORD_CHANGE_KINDS)[number];
export const isRecordChange = (kind: ProposalKind): kind is RecordChangeKind =>
	RECORD_CHANGE_KINDS.some((one) => one === kind);
/** The person's whole record put away, deleted or merged (`person-record-change.ts`). */
const PERSON_RECORD_KINDS = ['personArchive', 'personDelete', 'personMerge'] as const;
export type PersonRecordKind = (typeof PERSON_RECORD_KINDS)[number];
export const isPersonRecord = (kind: ProposalKind): kind is PersonRecordKind =>
	PERSON_RECORD_KINDS.some((one) => one === kind);
/** Cannot be taken back, so it is saved alone or not at all. */
export const standsAlone = ({ kind }: { kind: ProposalKind }): boolean =>
	kind === 'personDelete' || kind === 'personMerge';
export type ProposalKind =
	ItemKind | PersonChangeKind | RelatedKind | RecordChangeKind | PersonRecordKind;

export const isLinkKind = (kind: ProposalKind): kind is LinkKind =>
	LINK_KINDS.some((one) => one === kind);
export const isMembership = (kind: ProposalKind): kind is MembershipKind =>
	MEMBERSHIP_KINDS.some((one) => one === kind);
export const isRelated = (kind: ProposalKind): kind is RelatedKind =>
	isLinkKind(kind) || isMembership(kind);

const REMOVING: readonly ProposalKind[] = [
	'contactRemove',
	'linkRemove',
	'circleLeave',
	'tagRemove',
	'giftRemove',
	'todoRemove',
	'planRemove',
	'noteRemove',
	'dateRemove',
	'personDelete',
	'personMerge'
];
/** Whether the row takes something off; such a row never starts ticked. */
export const removes = ({ kind }: { kind: ProposalKind }) => REMOVING.includes(kind);
