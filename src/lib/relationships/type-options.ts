import type { Endpoints } from './endpoints';

// An asymmetric type is offered from both sides and the side decides `from`; a symmetric type is offered once.

/** The two labels a type carries, in the order the picker offers them. */
const RELATIONSHIP_SIDES = ['forward', 'reverse'] as const;

/** Which of a type's two labels a choice reads. */
export type RelationshipSide = (typeof RELATIONSHIP_SIDES)[number];

/** Separates the side from the type id in a posted choice; the side never contains it. */
const CHOICE_SEPARATOR = ':';

const isRelationshipSide = (value: string): value is RelationshipSide =>
	RELATIONSHIP_SIDES.some((side) => side === value);

/** What a type needs to carry to be offered in the picker. */
export interface SelectableType {
	id: string;
	symmetric: boolean;
}

/** One entry of the relationship picker: a type read from one of its sides. */
export interface RelationshipTypeOption<T extends SelectableType> {
	type: T;
	side: RelationshipSide;
	/** The form value that carries both, see `decodeRelationshipChoice`. */
	value: string;
}

/** The form value for one side of a type. */
export function encodeRelationshipChoice(typeId: string, side: RelationshipSide): string {
	return `${side}${CHOICE_SEPARATOR}${typeId}`;
}

/** The type and side a posted choice names, or null when it is not one Stella wrote. */
export function decodeRelationshipChoice(
	value: string
): { typeId: string; side: RelationshipSide } | null {
	const separator = value.indexOf(CHOICE_SEPARATOR);
	if (separator < 0) return null;

	const side = value.slice(0, separator);
	const typeId = value.slice(separator + CHOICE_SEPARATOR.length);
	if (typeId.length === 0) return null;
	if (!isRelationshipSide(side)) return null;

	return { typeId, side };
}

/** Asymmetric types twice (forward, reverse), symmetric once. */
export function relationshipTypeOptions<T extends SelectableType>(
	types: readonly T[]
): RelationshipTypeOption<T>[] {
	return types.flatMap((type) => {
		const forward: RelationshipTypeOption<T> = {
			type,
			side: 'forward',
			value: encodeRelationshipChoice(type.id, 'forward')
		};
		if (type.symmetric) return [forward];
		return [
			forward,
			{ type, side: 'reverse', value: encodeRelationshipChoice(type.id, 'reverse') }
		];
	});
}

/** The entry `?as=` asked for (docs/dev/02 §2.7), when offered. */
export function offeredChoice<T extends SelectableType>(
	options: readonly RelationshipTypeOption<T>[],
	asked: string | null
): string {
	return asked !== null && options.some((option) => option.value === asked) ? asked : '';
}

/** What the edit form preselects; a symmetric link read as `reverse` still matches, or a save would retype it. */
export function isChoiceOfLink<T extends SelectableType>(
	option: RelationshipTypeOption<T>,
	link: { typeId: string; side: RelationshipSide }
): boolean {
	if (option.type.id !== link.typeId) return false;
	return option.type.symmetric || option.side === link.side;
}

/** Endpoints for a link entered from `selfId`; reverse makes the other person `from`. */
export function endpointsForSide(
	selfId: string,
	targetId: string,
	side: RelationshipSide
): Endpoints {
	return side === 'reverse'
		? { fromContactId: targetId, toContactId: selfId }
		: { fromContactId: selfId, toContactId: targetId };
}
