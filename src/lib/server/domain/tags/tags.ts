import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import { phrase } from '../../../i18n/phrase';
import { TranslatableError } from '../../../i18n/translatable';
import { TAG_COLORS, type TagColor } from '../../../design/tag-colors';

// Tags are household-global; assignments to contacts are visibility-scoped in the adapter (docs/dev/02 §2.8).

const DEFAULT_COLOR: TagColor = 'blue';

/** Validate/normalise a tag colour: blank → default, unknown → error. */
export function resolveTagColor(color: string | null | undefined): TagColor {
	const trimmed = (color ?? '').trim();
	if (trimmed === '') return DEFAULT_COLOR;
	if ((TAG_COLORS as readonly string[]).includes(trimmed)) return trimmed as TagColor;
	throw new Error(`Unknown tag colour: ${trimmed}`);
}

/** The tag chosen went meanwhile, or carries another name now. */
export class TagGoneError extends TranslatableError {
	constructor() {
		super(phrase('assistant.error.tagGone'), 'TagGoneError');
	}
}

export interface Tag {
	id: string;
	householdId: string;
	name: string;
	color: TagColor;
}

export interface NewTag extends Tag {
	createdAt: number;
	updatedAt: number;
}

/** A tag's writes and the lookups they rest on; the lists are a read model (`TagListReads`). */
export interface TagRepository {
	findByName(householdId: string, name: string): Promise<Tag | null>;
	insert(tag: NewTag): Promise<void>;
	assign(contactId: string, tagId: string): Promise<void>;
	unassign(contactId: string, tagId: string): Promise<void>;
	/** How many contacts carry this tag, across the whole household — never viewer-scoped. */
	countAssignments(tagId: string): Promise<number>;
	/** Delete a tag, scoped to its household so a forged id cannot reach another one's. */
	deleteTag(householdId: string, tagId: string): Promise<void>;
	/** Delete every tag in the household nobody carries; answers how many went. */
	deleteOrphans(householdId: string): Promise<number>;
}

export interface TagDeps {
	tags: TagRepository;
	ids: IdGenerator;
	clock: Clock;
}

/** Find a tag by name in the household (creating it if needed) and assign it to a contact; `tagId` names the one meant, which is then never created. */
export async function assignTagByName(
	deps: TagDeps,
	householdId: string,
	contactId: string,
	name: string,
	color?: string | null,
	tagId?: string
): Promise<string> {
	const trimmedName = name.trim();
	if (trimmedName === '') {
		throw new Error('A tag needs a name.');
	}
	const resolvedColor = resolveTagColor(color);

	let tag = await deps.tags.findByName(householdId, trimmedName);
	if (tagId !== undefined && tag?.id !== tagId) throw new TagGoneError();
	if (!tag) {
		const now = deps.clock.now();
		const id = deps.ids.next();
		await deps.tags.insert({
			id,
			householdId,
			name: trimmedName,
			color: resolvedColor,
			createdAt: now,
			updatedAt: now
		});
		tag = { id, householdId, name: trimmedName, color: resolvedColor };
	}

	await deps.tags.assign(contactId, tag.id);
	return tag.id;
}

/** Take a tag off a contact and delete the tag once nobody in the whole household carries it, not only whom the actor sees (docs/dev/02 §2.8); the actor's `householdId` scopes the delete so a forged `tagId` cannot reach another household. */
export async function unassignTag(
	deps: Pick<TagDeps, 'tags'>,
	householdId: string,
	contactId: string,
	tagId: string
): Promise<void> {
	await deps.tags.unassign(contactId, tagId);
	if ((await deps.tags.countAssignments(tagId)) === 0) {
		await deps.tags.deleteTag(householdId, tagId);
	}
}

/** Deletes the tags nobody carries, left behind when a deleted contact's assignments go by cascade (docs/dev/02 §2.8); answers how many went, safe when none are orphaned. */
export async function pruneOrphanTags(
	deps: Pick<TagDeps, 'tags'>,
	householdId: string
): Promise<number> {
	return deps.tags.deleteOrphans(householdId);
}
