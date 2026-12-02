import { TranslatableError } from '../../../i18n/translatable';
import { phrase, type Phrase } from '../../../i18n/phrase';
import type { IdGenerator } from '../../id';
import type { Viewer } from '../../access/visibility';
import {
	RELATIONSHIP_CATEGORIES,
	type RelationshipCategory
} from '../../../relationships/categories';
import {
	PARENT_CHILD_TYPE_KEY,
	PARTNER_TYPE_KEYS,
	SIBLING_TYPE_KEY
} from '../../../relationships/type-keys';
import type { RelationshipType } from './relationships';

// Built-in types stay read-only for everyone, so the vocabulary can grow without anyone redefining what "Parent of" means.

/** Labels are shown inline on a relationship row; past this they stop being labels. */
const MAX_LABEL_LENGTH = 80;

/** Where custom types sort: after every built-in one (which occupy 0…18). */
export const CUSTOM_TYPE_SORT_ORDER = 100;

/** Keys `kinship-graph-read` feeds the inference engine on; a custom type with one would invent relatives, so none may be minted. */
const RESERVED_TYPE_KEYS: readonly string[] = [
	PARENT_CHILD_TYPE_KEY,
	SIBLING_TYPE_KEY,
	...PARTNER_TYPE_KEYS
];

/** A relationship type as entered; the machine key is derived, never typed. */
export interface RelationshipTypeInput {
	forwardLabel: string;
	reverseLabel: string;
	category: string;
	symmetric: boolean;
}

/** The checked, storable fields of a relationship type. */
export interface RelationshipTypeFields {
	forwardLabel: string;
	reverseLabel: string;
	category: RelationshipCategory;
	symmetric: boolean;
}

/** A relationship type could not be accepted as entered; the message names what is wrong. */
export class InvalidRelationshipTypeError extends TranslatableError {
	constructor(message: Phrase) {
		super(message, 'InvalidRelationshipTypeError');
	}
}

/** The built-in types are part of the app, not of a household's data. */
export class BuiltInRelationshipTypeError extends TranslatableError {
	constructor() {
		super(phrase('errors.relationshipType.builtIn'), 'BuiltInRelationshipTypeError');
	}
}

/** Relationships still point at this type, so it cannot be removed or reshaped. */
export class RelationshipTypeInUseError extends TranslatableError {
	constructor(readonly count: number) {
		super(phrase('errors.relationshipType.inUse', { count }), 'RelationshipTypeInUseError');
	}
}

const isCategory = (value: string): value is RelationshipCategory =>
	(RELATIONSHIP_CATEGORIES as readonly string[]).includes(value);

/** Checks and normalises the input; a symmetric type carries one label on both sides, so the two cannot disagree. */
export function parseRelationshipTypeFields(input: RelationshipTypeInput): RelationshipTypeFields {
	const forwardLabel = input.forwardLabel.trim();
	const reverseLabel = input.symmetric ? forwardLabel : input.reverseLabel.trim();
	if (!forwardLabel) {
		throw new InvalidRelationshipTypeError(phrase('errors.relationshipType.needsLabel'));
	}
	if (!reverseLabel) {
		throw new InvalidRelationshipTypeError(phrase('errors.relationshipType.needsBothLabels'));
	}
	if (forwardLabel.length > MAX_LABEL_LENGTH || reverseLabel.length > MAX_LABEL_LENGTH) {
		throw new InvalidRelationshipTypeError(
			phrase('errors.relationshipType.labelTooLong', { max: MAX_LABEL_LENGTH })
		);
	}
	if (!isCategory(input.category)) {
		throw new InvalidRelationshipTypeError(
			phrase('errors.relationshipType.unknownCategory', { category: input.category })
		);
	}
	return { forwardLabel, reverseLabel, category: input.category, symmetric: input.symmetric };
}

/** What a name has to be free of: the types this household can already use. */
export type ExistingTypeName = Pick<RelationshipType, 'id' | 'key' | 'forwardLabel'>;

const slugOf = (label: string): string =>
	label
		.normalize('NFD')
		.replace(/\p{M}+/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '_')
		.replace(/^_+|_+$/g, '');

/** Claims a name and derives its key; refuses a name in use by label or key (`friend` reads "Friend of") and the kinship keys; `exceptId` is the type renamed. */
export function claimTypeKey(
	forwardLabel: string,
	existing: readonly ExistingTypeName[],
	exceptId: string | null = null
): string {
	const key = slugOf(forwardLabel);
	if (!key) {
		throw new InvalidRelationshipTypeError(
			phrase('errors.relationshipType.unnameable', { label: forwardLabel })
		);
	}
	const taken = existing.some(
		(type) =>
			type.id !== exceptId &&
			(type.key === key || type.forwardLabel.toLowerCase() === forwardLabel.toLowerCase())
	);
	if (RESERVED_TYPE_KEYS.includes(key) || taken) {
		throw new InvalidRelationshipTypeError(
			phrase('errors.relationshipType.taken', { label: forwardLabel })
		);
	}
	return key;
}

/** A custom type as it is stored. */
export interface NewRelationshipType extends RelationshipTypeFields {
	id: string;
	householdId: string;
	key: string;
	sortOrder: number;
}

/** Reading and writing the relationship vocabulary (docs/dev/08 §8.3). */
export interface RelationshipTypeRepository {
	/** The built-in types plus the viewer's own household's; never another household's. */
	listTypes(viewer: Viewer): Promise<RelationshipType[]>;
	/** Resolves a type the viewer's household may use, else null (docs/dev/03 §3.6). */
	getType(viewer: Viewer, typeId: string): Promise<RelationshipType | null>;
	insertType(type: NewRelationshipType): Promise<void>;
	/** Rewrites a custom type of the viewer's household; false when there is none to rewrite. */
	updateTypeVisibleTo(
		viewer: Viewer,
		typeId: string,
		fields: RelationshipTypeFields
	): Promise<boolean>;
	/** Deletes a custom type of the viewer's household; false when there is none to delete. */
	deleteTypeVisibleTo(viewer: Viewer, typeId: string): Promise<boolean>;
	/** How many relationships the viewer may see are stored under this type. */
	countRelationshipsOfType(viewer: Viewer, typeId: string): Promise<number>;
	/** Moves every link of custom type `fromId` onto `intoId` and deletes it, atomically (a pair already linked by `intoId` keeps that link); false when `fromId` is not a custom type of the viewer's household. */
	mergeTypeInto(viewer: Viewer, fromId: string, intoId: string): Promise<boolean>;
}

/** How much each type is used — the read model of the vocabulary's settings screen. */
export interface RelationshipTypeUsageReads {
	/** `countRelationshipsOfType` for every type at once; a type with none is left out. */
	countRelationshipsByType(viewer: Viewer): Promise<Map<string, number>>;
}

export interface RelationshipTypeDeps {
	types: RelationshipTypeRepository;
	ids: IdGenerator;
}

/** Add a relationship type this household can then use like any built-in one. */
export async function createRelationshipType(
	deps: RelationshipTypeDeps,
	viewer: Viewer,
	input: RelationshipTypeInput
): Promise<string> {
	const fields = parseRelationshipTypeFields(input);
	const key = claimTypeKey(fields.forwardLabel, await deps.types.listTypes(viewer));
	const id = deps.ids.next();
	await deps.types.insertType({
		id,
		householdId: viewer.householdId,
		key,
		...fields,
		sortOrder: CUSTOM_TYPE_SORT_ORDER
	});
	return id;
}

/** Renames or recategorises a custom type; the key stays, as rewriting it would make the row a different thing. */
export async function editRelationshipType(
	deps: RelationshipTypeDeps,
	viewer: Viewer,
	typeId: string,
	input: RelationshipTypeInput
): Promise<boolean> {
	const existing = await deps.types.getType(viewer, typeId);
	if (!existing) return false;
	if (existing.householdId === null) throw new BuiltInRelationshipTypeError();

	const fields = parseRelationshipTypeFields(input);
	// The key stays, but the label is what the picker shows, so a rename must claim its new name too.
	claimTypeKey(fields.forwardLabel, await deps.types.listTypes(viewer), typeId);
	if (fields.symmetric !== existing.symmetric) {
		// Symmetry decides the stored direction (`relationshipPair`), so flipping it would strand rows written the other way.
		const count = await deps.types.countRelationshipsOfType(viewer, typeId);
		if (count > 0) throw new RelationshipTypeInUseError(count);
	}
	return deps.types.updateTypeVisibleTo(viewer, typeId, fields);
}

/** Remove a custom type. Refuses while relationships are still stored under it. */
export async function removeRelationshipType(
	deps: RelationshipTypeDeps,
	viewer: Viewer,
	typeId: string
): Promise<boolean> {
	const existing = await deps.types.getType(viewer, typeId);
	if (!existing) return false;
	if (existing.householdId === null) throw new BuiltInRelationshipTypeError();

	const count = await deps.types.countRelationshipsOfType(viewer, typeId);
	if (count > 0) throw new RelationshipTypeInUseError(count);
	return deps.types.deleteTypeVisibleTo(viewer, typeId);
}

/** Whether `into` can take over `from`'s links: symmetry decides the stored direction and a one-way type which end is which, so folding across would invent or lose a direction. */
export const canMergeInto = (
	from: Pick<RelationshipType, 'id' | 'symmetric'>,
	into: Pick<RelationshipType, 'id' | 'symmetric'>
): boolean => from.id !== into.id && from.symmetric === into.symmetric;

/** Folds a custom type into another, links the viewer cannot see included: the type is the household's, and one row left would keep it. */
export async function mergeRelationshipType(
	deps: Pick<RelationshipTypeDeps, 'types'>,
	viewer: Viewer,
	fromId: string,
	intoId: string
): Promise<boolean> {
	const from = await deps.types.getType(viewer, fromId);
	const into = await deps.types.getType(viewer, intoId);
	if (!from || !into) return false;
	if (from.householdId === null) throw new BuiltInRelationshipTypeError();
	if (from.id === into.id) {
		throw new InvalidRelationshipTypeError(phrase('errors.relationshipType.mergeIntoItself'));
	}
	if (!canMergeInto(from, into)) {
		throw new InvalidRelationshipTypeError(phrase('errors.relationshipType.mergeShape'));
	}
	return deps.types.mergeTypeInto(viewer, fromId, intoId);
}
