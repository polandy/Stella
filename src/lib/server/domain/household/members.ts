import type { Viewer } from '../../access/visibility';

// Everything members write carries their user id; the story turns it into a name here, so a page never knows how accounts are stored (docs/dev/02 §2.1).

/** One member of a household, as far as anything outside the account layer needs to know. */
export interface HouseholdMember {
	id: string;
	name: string;
}

export interface MemberRepository {
	/** Who belongs to the household now. */
	listMembers(householdId: string): Promise<HouseholdMember[]>;
	/** Everyone who ever wrote in the household: the members, and those an admin removed, whose work keeps their name (docs/dev/02 §2.1). */
	listAuthors(householdId: string): Promise<HouseholdMember[]>;
}

export interface MemberDeps {
	members: MemberRepository;
}

/** A lookup from user id to name for one household; ids from anywhere else answer `null`, so an outsider's item is never attributed to a name. */
export async function authorNames(
	deps: { members: Pick<MemberRepository, 'listAuthors'> },
	householdId: string
): Promise<(userId: string) => string | null> {
	const authors = await deps.members.listAuthors(householdId);
	const byId = new Map(authors.map((author) => [author.id, author.name]));
	return (userId) => byId.get(userId) ?? null;
}

/** The household as it is now (a removed member no longer offered), the viewer first as "You", the rest in household order (docs/dev/02 §2.22.2). */
export async function membersViewerFirst(
	deps: MemberDeps,
	viewer: Viewer
): Promise<HouseholdMember[]> {
	const members = await deps.members.listMembers(viewer.householdId);
	return [
		...members.filter((member) => member.id === viewer.id),
		...members.filter((member) => member.id !== viewer.id)
	];
}
