import type { LinkedPhrase } from '#lib/i18n/linked.js';
import type { KinVariant } from '#lib/kinship/kinship.js';
import type { Answer } from './claims';
import type { SuggestionView } from './view';

// Rules answer a `Trigger` from the view and never name a message key, repository or route (docs/dev/04 ADR-055).

/** The link that was just stored. For `parent`, `fromId` is the parent and `toId` the child. */
export interface PrimaryLink {
	kind: 'parent' | 'sibling' | 'partner';
	fromId: string;
	toId: string;
}

/** What a suggested link would record; partner and step ties are never suggested; each maps to one built-in type. */
export const RELATIONS = [
	'parent',
	'sibling',
	'half-sibling',
	'grandparent',
	'great-grandparent',
	'aunt-uncle',
	'cousin',
	'parent-in-law',
	'sibling-in-law'
] as const;

/** One of `RELATIONS`. */
export type Relation = (typeof RELATIONS)[number];

/** Relations whose `fromId` is the elder; the claim is about the younger end. */
const DIRECTED: ReadonlySet<Relation> = new Set([
	'parent',
	'grandparent',
	'great-grandparent',
	'aunt-uncle',
	'parent-in-law'
]);

/** Whether a relation has an elder end, which then stands at `fromId`. */
export const isDirected = (relation: Relation): boolean => DIRECTED.has(relation);

/** The producing rule (docs/dev/02 §2.4.1), shown to the household and used for deterministic order. */
export type RuleId = 'L1' | 'L2' | 'L3' | 'K1';

/** `certain` is a logical consequence of what was entered, not a guess. */
export type Confidence = 'certain' | 'likely' | 'possible';

/** What the engine answers; `person-reviewed` is the one trigger no write raises, `household-reviewed` reaches people nobody opened. */
export type Trigger =
	| {
			kind: 'link-stored';
			link: PrimaryLink;
			/** Whose page the link was entered on; L3 stays quiet when it was the child's. */
			enteredFrom?: string;
	  }
	| { kind: 'person-reviewed'; subjectId: string }
	| { kind: 'household-reviewed' };

/** A link Stella offers to store, with the sentence explaining why it is offered. */
export interface LinkSuggestion {
	kind: 'link';
	ruleId: RuleId;
	confidence: Confidence;
	relation: Relation;
	/** For a directed relation (`isDirected`), `fromId` is the elder and `toId` the younger. */
	fromId: string;
	toId: string;
	/** Unsaid until the edge knows the language, still carrying the people it names. */
	reason: LinkedPhrase;
	/** The gender of the person the sentence names, so it reads *an aunt of*; K1 only. */
	variant?: KinVariant;
	/** Who declined and when, or null while it stands; only filled when the caller asked to see declined claims. */
	dismissed: Answer | null;
}

/** What a rule may offer; only links today. */
export type Suggestion = LinkSuggestion;

/** A rule: pure, and answering only the triggers it registered for. */
export type Rule = (trigger: Trigger, view: SuggestionView) => Suggestion[];
