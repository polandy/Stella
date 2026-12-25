import * as v from 'valibot';
import type { Command, CommandPayloads, CommandType } from '../../../commands/commands';
import { PARENT_KINDS } from '../../../relationships/parent-kinds';
import { FORMER_RELATIONSHIP_STATUS, RELATIONSHIP_STATUSES } from '../../../relationships/status';
import { GENERATION_TYPE_KEYS } from '../../../relationships/type-keys';
import type { Viewer } from '../../access/visibility';
import type { CircleDirectoryReads } from '../circles/directory';
import type { CommandActor, CommandHandlers } from '../commands/dispatch';
import {
	guardExclusions,
	RelationshipExcludedError,
	type ExclusionSource
} from '../relationships/exclusions';
import type { RelationshipTypeRepository } from '../relationships/relationship-types';
import type { NewRelationship, RelationshipRepository } from '../relationships/relationships';

// What takes back a change to a link, a circle or a tag (docs/dev/02 §2.28.5): the row as it was is put in its place again.

export const RELATED_TYPES = [
	'relationship.add',
	'relationship.edit',
	'relationship.remove',
	'circle.join',
	'circle.leave',
	'tag.assign',
	'tag.remove'
] as const satisfies readonly CommandType[];
type RelatedType = (typeof RELATED_TYPES)[number];
type RelatedCommand = Extract<Command, { type: RelatedType }>;

export const isRelatedChange = (command: Command): command is RelatedCommand =>
	RELATED_TYPES.some((type) => type === command.type);

/** Whether the command would make a circle or a tag by its name, which no change set does. */
export const mayCreateGroup = (command: Command): boolean =>
	(command.type === 'circle.join' && command.payload.circleId === undefined) ||
	(command.type === 'tag.assign' && command.payload.tagId === undefined);

const text = v.nullable(v.string());
const times = { createdAt: v.number(), updatedAt: v.number() };
const LinkRow = v.object({
	id: v.string(),
	householdId: v.string(),
	fromContactId: v.string(),
	toContactId: v.string(),
	typeId: v.string(),
	description: text,
	sinceDate: text,
	untilDate: text,
	parentKind: v.nullable(v.picklist(PARENT_KINDS)),
	status: v.picklist(RELATIONSHIP_STATUSES),
	createdBy: v.string(),
	...times
});
const MembershipRow = v.object({
	id: v.string(),
	circleId: v.string(),
	contactId: v.string(),
	role: text,
	startDate: text,
	endDate: text,
	note: text,
	createdBy: v.string(),
	...times
});
const TagRow = v.object({
	id: v.string(),
	householdId: v.string(),
	name: v.string(),
	color: v.string(),
	...times
});
export type MembershipRow = v.InferOutput<typeof MembershipRow>;
export type TagRow = v.InferOutput<typeof TagRow>;

/** The row on both sides of the change; null where there was none. */
const sides = <S extends v.GenericSchema>(row: S) => ({
	before: v.nullable(row),
	after: v.nullable(row)
});
export const RELATED_CHANGES = [
	v.object({ of: v.literal('link'), ...sides(LinkRow) }),
	v.object({ of: v.literal('membership'), ...sides(MembershipRow) }),
	v.object({ of: v.literal('tag'), ...sides(TagRow) })
] as const;
type RelatedChange = v.InferOutput<(typeof RELATED_CHANGES)[number]>;

/** Reads a link, a membership or a tag carried as whole rows, and puts one back past the rules a new one goes through; only what the viewer sees. */
export interface RelatedRowStore {
	linkRow(viewer: Viewer, id: string): Promise<object | null>;
	/** Writes the row over the one there, or inserts it again. */
	putLink(viewer: Viewer, row: NewRelationship): Promise<void>;
	membershipRow(viewer: Viewer, circleId: string, contactId: string): Promise<MembershipRow | null>;
	/** False, with nothing written, once the circle is gone or out of sight. */
	putMembership(viewer: Viewer, row: MembershipRow): Promise<boolean>;
	/** The tag as `contactId` carries it; null while they do not. */
	carriedTag(viewer: Viewer, contactId: string, tagId: string): Promise<TagRow | null>;
	/** Gives the tag back, made again if it went with its last carrier; one of that name made since serves as well. */
	putTag(viewer: Viewer, contactId: string, row: TagRow): Promise<void>;
}

export interface RelatedStores {
	rows: RelatedRowStore;
	circles: Pick<CircleDirectoryReads, 'listVisibleTo'>;
	/** What a link put back is judged by. */
	links: ExclusionSource & {
		relationships: Pick<RelationshipRepository, 'exists'>;
		types: Pick<RelationshipTypeRepository, 'getType'>;
	};
}

interface RelatedDeps {
	stores: RelatedStores;
	handlers: CommandHandlers;
}

const viewerOf = ({ userId, householdId }: CommandActor): Viewer => ({ id: userId, householdId });

/** Whether `row` may stand again beside what was linked since. */
async function mayStand(
	{ links }: RelatedStores,
	viewer: Viewer,
	contactId: string,
	row: NewRelationship
): Promise<boolean> {
	const type = await links.types.getType(viewer, row.typeId);
	if (!type) return false;
	const { fromContactId, toContactId, typeId, id } = row;
	if (await links.relationships.exists(fromContactId, toContactId, typeId, id)) return false;
	const isOneWay = GENERATION_TYPE_KEYS.includes(type.key);
	if (isOneWay && (await links.relationships.exists(toContactId, fromContactId, typeId, id)))
		return false;
	try {
		await guardExclusions(links, viewer, row, type, contactId, {
			exceptId: id,
			former: row.status === FORMER_RELATIONSHIP_STATUS,
			...(row.parentKind && { parentKind: row.parentKind })
		});
		return true;
	} catch (err) {
		if (err instanceof RelationshipExcludedError) return false;
		throw err;
	}
}

/** Generic, so that the handler and its payload are known to belong together. */
const apply = <T extends RelatedType>(
	handlers: CommandHandlers,
	actor: CommandActor,
	{ type, payload }: { type: T; payload: CommandPayloads[T] }
) => handlers[type](actor, payload);

/** Which record `command` is about and how it reads; an added link has no id before it is written. */
function subjectOf({ rows }: RelatedStores, viewer: Viewer, command: RelatedCommand) {
	const { contactId } = command.payload;
	switch (command.type) {
		case 'relationship.add':
		case 'relationship.edit':
		case 'relationship.remove':
			return {
				of: 'link' as const,
				id: 'relationshipId' in command.payload ? command.payload.relationshipId : null,
				read: (id: string) => rows.linkRow(viewer, id)
			};
		case 'circle.join':
		case 'circle.leave':
			return {
				of: 'membership' as const,
				id: command.payload.circleId ?? null,
				read: (id: string) => rows.membershipRow(viewer, id, contactId)
			};
		case 'tag.assign':
		case 'tag.remove':
			return {
				of: 'tag' as const,
				id: command.payload.tagId ?? null,
				read: (id: string) => rows.carriedTag(viewer, contactId, id)
			};
	}
}

const idIn = (result: object): string => {
	const [id] = Object.values(result);
	if (typeof id !== 'string') throw new Error('A change to a link, a circle or a tag has one id');
	return id;
};

async function titleOf(
	{ circles }: RelatedStores,
	viewer: Viewer,
	{ payload: { contactId } }: RelatedCommand,
	change: RelatedChange,
	nameOf: (contactId: string) => Promise<string | undefined>
): Promise<string | undefined> {
	if (change.of === 'tag') return (change.after ?? change.before)?.name;
	if (change.of === 'link') {
		const row = change.after ?? change.before;
		return nameOf((row?.fromContactId === contactId ? row.toContactId : row?.fromContactId) ?? '');
	}
	const id = (change.after ?? change.before)?.circleId;
	return (await circles.listVisibleTo(viewer)).find((circle) => circle.id === id)?.name;
}

/** Applies the change and answers the row on both sides; the other person, the circle or the tag names it. */
export async function writeRelated(
	{ stores, handlers }: RelatedDeps,
	actor: CommandActor,
	command: RelatedCommand,
	nameOf: (contactId: string) => Promise<string | undefined>
) {
	const viewer = viewerOf(actor);
	const { of, id, read } = subjectOf(stores, viewer, command);
	const before = id === null ? null : await read(id);
	const recordId = idIn(await apply(handlers, actor, command));
	const after = await read(recordId);
	const change = v.parse(v.variant('of', RELATED_CHANGES), { of, before, after });
	return {
		recordId,
		title: (await titleOf(stores, viewer, command, change, nameOf)) ?? '',
		change
	};
}

const same = (a: object | null, b: object | null) => JSON.stringify(a) === JSON.stringify(b);

/** Takes the change back; false, with nothing written, when the record changed since or may not stand again. */
export async function relatedBack(
	{ stores, handlers }: RelatedDeps,
	actor: CommandActor,
	contactId: string,
	change: RelatedChange
): Promise<boolean> {
	const viewer = viewerOf(actor);
	const { rows } = stores;
	switch (change.of) {
		case 'link': {
			const { before, after } = change;
			const id = (after ?? before)?.id ?? '';
			const now = await rows.linkRow(viewer, id);
			if (!same(now && v.parse(LinkRow, now), after)) return false;
			if (!before) {
				await handlers['relationship.remove'](actor, { contactId, relationshipId: id });
				return true;
			}
			if (!(await mayStand(stores, viewer, contactId, before))) return false;
			await rows.putLink(viewer, before);
			return true;
		}
		case 'membership': {
			const { before, after } = change;
			const circleId = (after ?? before)?.circleId ?? '';
			const now = await rows.membershipRow(viewer, circleId, contactId);
			if (!same(now && v.parse(MembershipRow, now), after)) return false;
			if (before) return after !== null || rows.putMembership(viewer, before);
			await handlers['circle.leave'](actor, { contactId, circleId });
			return true;
		}
		case 'tag': {
			const { before, after } = change;
			const tagId = (after ?? before)?.id ?? '';
			const now = await rows.carriedTag(viewer, contactId, tagId);
			// A tag renamed or recoloured since is still the one given.
			if ((now === null) !== (after === null)) return false;
			if (!before) await handlers['tag.remove'](actor, { contactId, tagId });
			else if (!after) await rows.putTag(viewer, contactId, before);
			return true;
		}
	}
}
