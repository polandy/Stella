import { phrase } from '../../../i18n/phrase';
import { relationshipPair } from '../../../relationships/endpoints';
import type { ParentKind } from '../../../relationships/parent-kinds';
import {
	CURRENT_RELATIONSHIP_STATUS,
	FORMER_RELATIONSHIP_STATUS,
	WIDOWED_READING
} from '../../../relationships/status';
import {
	decodeRelationshipChoice,
	endpointsForSide,
	type RelationshipSide
} from '../../../relationships/type-options';
import { GENERATION_TYPE_KEYS, PARTNER_TYPE_KEYS } from '../../../relationships/type-keys';
import type { Viewer } from '../../access/visibility';
import { todayFor } from '../../../dates/today';
import type { Clock } from '../../clock';
import { UnknownRelationshipTypeError } from './add-checked';
import {
	parseRelationshipDetails,
	type RelationshipDetails,
	type RelationshipDetailsInput
} from './details';
import { guardExclusions, type ExclusionSource } from './exclusions';
import {
	InvalidRelationshipTypeError,
	type RelationshipTypeRepository
} from './relationship-types';
import {
	ContradictoryRelationshipError,
	DuplicateRelationshipError,
	RelationshipGoneError,
	type RelationshipRepository,
	type RelationshipType,
	type Retype,
	type StoredRelationship
} from './relationships';

/** What an edit reads and writes: the link itself, and what a retype is judged against. */
export interface EditRelationshipDeps extends ExclusionSource {
	relationships: Pick<RelationshipRepository, 'exists' | 'findVisibleTo' | 'updateVisibleTo'>;
	types: Pick<RelationshipTypeRepository, 'getType'>;
	clock: Clock;
}

/** One edit of a link that is already there: its specifics, and optionally its type. */
export interface EditRelationshipInput extends RelationshipDetailsInput {
	relationshipId: string;
	/** Whose profile the edit was made from — the chosen side is read from their perspective. */
	perspectiveContactId: string;
	/** The type and the side it was read from; absent leaves the type alone. */
	typeChoice?: { typeId: string; side: RelationshipSide } | null;
}

/** The endpoint of `link` that is not `contactId`, or null when they are not an endpoint. */
function otherEndpointOf(link: StoredRelationship, contactId: string): string | null {
	if (contactId === link.fromContactId) return link.toContactId;
	if (contactId === link.toContactId) return link.fromContactId;
	return null;
}

/** Where a retyped link lands, read from the editing profile (null when not an endpoint); both guards leave the link itself out, or it would refuse itself. */
async function planRetype(
	deps: EditRelationshipDeps,
	viewer: Viewer,
	current: StoredRelationship,
	type: RelationshipType,
	perspectiveContactId: string,
	choice: { side: RelationshipSide; former: boolean; parentKind?: ParentKind }
): Promise<Retype | null> {
	const otherContactId = otherEndpointOf(current, perspectiveContactId);
	if (otherContactId === null) return null;

	const asked = endpointsForSide(perspectiveContactId, otherContactId, choice.side);
	const endpoints = relationshipPair(asked.fromContactId, asked.toContactId, type.symmetric);

	if (
		await deps.relationships.exists(
			endpoints.fromContactId,
			endpoints.toContactId,
			type.id,
			current.id
		)
	) {
		throw new DuplicateRelationshipError();
	}
	if (
		GENERATION_TYPE_KEYS.includes(type.key) &&
		(await deps.relationships.exists(
			endpoints.toContactId,
			endpoints.fromContactId,
			type.id,
			current.id
		))
	) {
		throw new ContradictoryRelationshipError();
	}

	await guardExclusions(deps, viewer, endpoints, type, perspectiveContactId, {
		exceptId: current.id,
		former: choice.former,
		parentKind: choice.parentKind
	});

	return { endpoints, typeId: type.id };
}

/** Whether the edit leaves a widowed tie as stored: the death ended it, so its own passed until day must not make it former. */
async function staysWidowed(
	deps: EditRelationshipDeps,
	viewer: Viewer,
	input: EditRelationshipInput,
	details: RelationshipDetails,
	typeKey: string
): Promise<boolean> {
	const asked = input.status?.trim() || CURRENT_RELATIONSHIP_STATUS;
	if (asked === details.status || !PARTNER_TYPE_KEYS.includes(typeKey)) return false;
	const ties = await deps.ties.listForContactVisibleTo(viewer, input.perspectiveContactId);
	const stored = ties.find((tie) => tie.id === input.relationshipId);
	return (
		stored?.reading === WIDOWED_READING &&
		stored.status === asked &&
		stored.untilDate === details.untilDate
	);
}

/** Corrects a link's specifics and type, re-running the creation guards; false when not visible, as for a missing one, so no private person is learnt of. */
export async function editRelationship(
	deps: EditRelationshipDeps,
	viewer: Viewer,
	input: EditRelationshipInput
): Promise<boolean> {
	const current = await deps.relationships.findVisibleTo(viewer, input.relationshipId);
	if (!current) return false;
	const type = await deps.types.getType(viewer, input.typeChoice?.typeId ?? current.typeId);
	if (!type && input.typeChoice) {
		throw new InvalidRelationshipTypeError(phrase('errors.relationshipType.gone'));
	}
	// The kind belongs to the type the link carries once saved; unsaid keeps the stored one.
	const sameType = !input.typeChoice || input.typeChoice.typeId === current.typeId;
	const parsed = parseRelationshipDetails(
		{ ...input, parentKind: input.parentKind ?? (sameType ? current.parentKind : null) },
		type?.key ?? '',
		todayFor(deps.clock)
	);
	const details = (await staysWidowed(deps, viewer, input, parsed, type?.key ?? ''))
		? { ...parsed, status: CURRENT_RELATIONSHIP_STATUS }
		: parsed;
	const parentKind = details.parentKind ?? undefined;

	let retype: Retype | null = null;
	if (input.typeChoice && type) {
		retype = await planRetype(deps, viewer, current, type, input.perspectiveContactId, {
			side: input.typeChoice.side,
			former: details.status === FORMER_RELATIONSHIP_STATUS,
			parentKind
		});
		if (!retype) return false;
	} else if (
		type &&
		// A former partnership made current, or a parent link given another kind, is a new claim against the one-partner and parent rules.
		(details.status !== FORMER_RELATIONSHIP_STATUS || parentKind) &&
		otherEndpointOf(current, input.perspectiveContactId) !== null
	) {
		await guardExclusions(deps, viewer, current, type, input.perspectiveContactId, {
			exceptId: current.id,
			former: details.status === FORMER_RELATIONSHIP_STATUS,
			parentKind
		});
	}

	return deps.relationships.updateVisibleTo(
		viewer,
		input.relationshipId,
		{ ...details, retype },
		deps.clock.now()
	);
}

/** An edit as the command brings it: a link gone or out of sight is a refusal, not a `false`. */
export async function editRelationshipChecked(
	deps: EditRelationshipDeps,
	viewer: Viewer,
	{
		contactId,
		typeChoice,
		...details
	}: RelationshipDetailsInput & {
		contactId: string;
		relationshipId: string;
		typeChoice: string | null;
	}
): Promise<{ relationshipId: string }> {
	const choice = typeChoice === null ? null : decodeRelationshipChoice(typeChoice);
	if (typeChoice !== null && !choice) throw new UnknownRelationshipTypeError();
	const edit = { ...details, perspectiveContactId: contactId, typeChoice: choice };
	if (!(await editRelationship(deps, viewer, edit))) throw new RelationshipGoneError();
	return { relationshipId: details.relationshipId };
}
