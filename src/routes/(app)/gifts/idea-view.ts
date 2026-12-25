import type { OpenIdea } from '#lib/server/domain/gifts/gifts.js';
import { giverViewOf } from '#lib/gifts/giver.js';
import { handsOver } from '#lib/gifts/occasions.js';
import { alsoFor, giftGroupPanelPath } from '#lib/gifts/group-panel.js';
import { firstName } from '#lib/story/author.js';
import type { WhenState } from '#lib/when/state.js';

/** A group of the listed ideas, with everyone in it the viewer may see. */
export interface IdeaGroup {
	id: string;
	members: readonly { contactId: string; name: string }[];
}

// The same words as on the person's Gifts card (docs/dev/02 §2.25.6), including whether only the viewer sees it.
export function openIdeaView(
	idea: OpenIdea & { whenState: WhenState | null },
	viewerId: string,
	nameOfAuthor: (userId: string) => string | null,
	groups: readonly IdeaGroup[],
	householdGivers: ReadonlySet<string>
) {
	const group = idea.groupId && groups.find((found) => found.id === idea.groupId);
	const mine = idea.createdBy === viewerId;
	return {
		id: idea.id,
		contactId: idea.contactId,
		contactName: idea.contactName,
		avatarPhotoId: idea.avatarPhotoId,
		title: idea.title,
		value: idea.value,
		note: idea.note,
		url: idea.url,
		visibility: idea.visibility,
		when: idea.when,
		whenState: idea.whenState,
		hiddenFromRecipient: idea.hiddenFromRecipient,
		giver: giverViewOf(idea),
		/** The household hands it over itself, so it reads *Bought* (D17). */
		ours: handsOver(giverViewOf(idea), householdGivers),
		mine,
		notedBy: mine ? null : firstName(nameOfAuthor(idea.createdBy)),
		group: group
			? {
					names: alsoFor(group.members, idea.contactId),
					href: giftGroupPanelPath(idea.contactId, group.id)
				}
			: null
	};
}

export type OpenIdeaView = ReturnType<typeof openIdeaView>;
