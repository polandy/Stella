import type { Visibility } from '../../../access/visibility';
import type { CircleKind } from '../../circles/circles';
import type { ContactFieldKind } from '../../../../people/contact-fields';

// People are named by refs the sender chose; `source` plus a ref is the stable id, so re-sending is a no-op, and the API never decides two names are one person.

/** One way to reach somebody, as the profile lists it. */
export interface ApiContactField {
	kind: ContactFieldKind;
	value: string;
	label: string | null;
}

/** Moving in with somebody the document names, in place of typing their address again (docs/dev/02 §2.2). */
export interface ApiHome {
	with: string;
}

/** A person the document introduces. */
export interface ApiNewPerson {
	ref: string;
	displayName: string | null;
	firstName: string | null;
	lastName: string | null;
	nickname: string | null;
	description: string | null;
	/** `YYYY-MM-DD`, or `--MM-DD` when the year is unknown. */
	birthDate: string | null;
	fields: ApiContactField[];
	home?: ApiHome;
}

/** Someone already in Stella; their `fields` only ever add, never change or remove one. */
export interface ApiExistingPerson {
	ref: string;
	existingId: string;
	fields: ApiContactField[];
	home?: ApiHome;
}

export type ApiPerson = ApiNewPerson | ApiExistingPerson;

/** A link between two refs, by the key of its relationship type (`parent_child`, `friend`, …). */
export interface ApiRelationship {
	/** The forward-label side: for `parent_child`, the parent. */
	from: string;
	to: string;
	type: string;
}

/** Somebody's place in a circle. */
export interface ApiMembership {
	person: string;
	role: string | null;
	startDate: string | null;
	endDate: string | null;
}

/** A circle the document introduces. */
export interface ApiNewCircle {
	ref: string;
	name: string;
	/** `other` when absent. */
	kind: CircleKind | null;
	description: string | null;
	startDate: string | null;
	endDate: string | null;
	/** The ref of a circle listed **earlier** in the document, which this one sits inside. */
	parent: string | null;
	members: ApiMembership[];
}

/** What a circle says about itself, as a document may set it on one already in Stella. */
export interface ApiCircleDetails {
	name: string;
	kind: CircleKind;
	description: string | null;
	startDate: string | null;
	endDate: string | null;
	/** The ref of a circle listed **earlier** in the document; `null` puts it at the top. */
	parent: string | null;
}

/** `details` holds only what the entry names: one left out stays, `null` clears one that may be empty. */
export interface ApiExistingCircle {
	ref: string;
	existingId: string;
	members: ApiMembership[];
	details: Partial<ApiCircleDetails>;
}

export type ApiCircle = ApiNewCircle | ApiExistingCircle;

/** The whole request body. */
export interface ApiImportDocument {
	/** Names the batch; with each ref it forms the ids of what is created. */
	source: string;
	/** For every person and circle created; the member's own default when absent. */
	visibility: Visibility | null;
	people: ApiPerson[];
	relationships: ApiRelationship[];
	circles: ApiCircle[];
}

/** Whether a document entry points at someone already in Stella. */
export const isExistingPerson = (person: ApiPerson): person is ApiExistingPerson =>
	'existingId' in person;

/** Whether a document entry points at a circle already in Stella. */
export const isExistingCircle = (circle: ApiCircle): circle is ApiExistingCircle =>
	'existingId' in circle;

// Readable ids joined with `~`, unreserved in a URL, so they survive as a path segment (like the vCard import's).
const ID_SEPARATOR = '~';
const ID_PREFIX = 'api';

const idOf = (...parts: string[]) => [ID_PREFIX, ...parts].join(ID_SEPARATOR);

/** The stable id of the person a document introduces under `ref`. */
export const personIdFor = (source: string, ref: string) => idOf(source, 'p', ref);

/** The stable id of one of that person's contact fields, by its position in the document. */
export const fieldIdFor = (source: string, ref: string, index: number) =>
	idOf(source, 'p', ref, 'f', String(index));

/** The stable id of a circle the document introduces. */
export const circleIdFor = (source: string, ref: string) => idOf(source, 'c', ref);

/** The stable id of the home a document makes of somebody's one address. */
export const homeIdFor = (source: string, ref: string) => idOf(source, 'h', ref);

/** The stable id of a membership, one per person and circle. */
export const membershipIdFor = (source: string, circleRef: string, personRef: string) =>
	idOf(source, 'm', circleRef, personRef);

/** The stable id of a link, from its stored (canonical) direction. */
export const relationshipIdFor = (
	source: string,
	fromRef: string,
	typeKey: string,
	toRef: string
) => idOf(source, 'r', fromRef, typeKey, toRef);
