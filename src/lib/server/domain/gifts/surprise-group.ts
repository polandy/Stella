// What a member is kept from by their gift being in a group (docs/dev/02 §2.25.11).

import type { OwnPersonReads } from '../shared/idea-on-person';

export interface GroupHolder {
	id: string;
	contactId: string;
	hiddenFromRecipient: boolean;
}

/** A gift still there after a change; `grouped` false once it has left the group. */
export interface GroupHolderAfter extends GroupHolder {
	grouped: boolean;
}

/** Whether a change shows a member a hidden sibling; `memberPeople` are members' own person records, and a removed gift is absent from `after`. */
export function revealsSurprise(
	before: readonly GroupHolder[],
	after: readonly GroupHolderAfter[],
	memberPeople: ReadonlySet<string>
): boolean {
	const was = new Map(before.map((h) => [h.id, h]));
	const inGroup = new Set(after.filter((h) => h.grouped).map((h) => h.contactId));
	return before
		.filter((h) => memberPeople.has(h.contactId))
		.some(({ contactId: member }) =>
			after.some((now) => {
				const then = was.get(now.id);
				if (!then?.hiddenFromRecipient || then.contactId === member) return false;
				const covered = now.contactId === member || (now.grouped && inGroup.has(member));
				return !(now.hiddenFromRecipient && covered);
			})
		);
}

/** What a change does to a gift of the group: gone, or out of it with these. */
export type GroupChange = Pick<GroupHolder, 'contactId' | 'hiddenFromRecipient'> | null;

export interface SurpriseGroupDeps {
	/** Every gift of a group, also those the actor may not see. */
	recipients: { listRecipientsOf(householdId: string, groupId: string): Promise<GroupHolder[]> };
	ownPeople: Pick<OwnPersonReads, 'memberWhoseOwnPerson'>;
}

/** `revealsSurprise` for the gifts `changes` names; every other gift of the group stays as it is. */
export async function givesSurpriseAway(
	{ recipients, ownPeople }: SurpriseGroupDeps,
	householdId: string,
	groupId: string,
	changes: ReadonlyMap<string, GroupChange>
): Promise<boolean> {
	const before = await recipients.listRecipientsOf(householdId, groupId);
	const after = before.flatMap((h): GroupHolderAfter[] => {
		const change = changes.get(h.id);
		if (change === undefined) return [{ ...h, grouped: true }];
		return change === null ? [] : [{ id: h.id, ...change, grouped: false }];
	});
	const members = new Set<string>();
	for (const { contactId } of before)
		if ((await ownPeople.memberWhoseOwnPerson(householdId, contactId)) !== null)
			members.add(contactId);
	return revealsSurprise(before, after, members);
}
