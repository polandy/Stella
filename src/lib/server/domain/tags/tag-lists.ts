import type { Viewer } from '../../access/visibility';
import type { ContactSummary } from '../contacts/contacts';
import type { Tag } from './tags';

// Tag lists (docs/dev/02 §2.8), a read model apart from `TagRepository`; the adapter scopes them through `access/` (docs/dev/03 §3.7), so a private contact's tag stays private.

export interface TagListReads {
	/** Every tag of the household, by name — tags are household-global. */
	listByHousehold(householdId: string): Promise<Tag[]>;
	/** The tags one person carries, by name. */
	listForContactVisibleTo(viewer: Viewer, contactId: string): Promise<Tag[]>;
	/** The people who carry one tag, by name, as the directory lists them. */
	listContactsByTagVisibleTo(viewer: Viewer, tagId: string): Promise<ContactSummary[]>;
}

export interface TagListDeps {
	tagLists: TagListReads;
}

export async function listTags(deps: TagListDeps, householdId: string): Promise<Tag[]> {
	return deps.tagLists.listByHousehold(householdId);
}

export async function listTagsForContact(
	deps: TagListDeps,
	viewer: Viewer,
	contactId: string
): Promise<Tag[]> {
	return deps.tagLists.listForContactVisibleTo(viewer, contactId);
}

export async function listContactsByTag(
	deps: TagListDeps,
	viewer: Viewer,
	tagId: string
): Promise<ContactSummary[]> {
	return deps.tagLists.listContactsByTagVisibleTo(viewer, tagId);
}
