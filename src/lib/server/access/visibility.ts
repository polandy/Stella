// The central access rules (docs/dev/03 §3.7, docs/dev/02 §2.10): pure, the one source of "who may see what"; nothing else authorises record access.

export type Visibility = 'shared' | 'private';
export type UserId = string;
export type HouseholdId = string;

export interface Viewer {
	id: UserId;
	householdId: HouseholdId;
}

/** A viewer plus whether they are an admin (docs/dev/03 §3.7), which the visibility rules never look at. */
export interface Remover extends Viewer {
	isAdmin: boolean;
}

/** A contact's visibility, the root of every access decision. */
export interface ContactAccess {
	householdId: HouseholdId;
	/** `created_by`, the member who owns the contact. */
	ownerId: UserId;
	visibility: Visibility;
}

/** A record hanging off a contact (note, photo, interaction). */
export interface ChildRecordAccess {
	/** `created_by`, its author. */
	ownerId: UserId;
	visibility: Visibility;
	contact: ContactAccess;
}

/** Same household and shared, or private and the viewer's own; another household never sees it, and an admin gets no exception on another's private records. */
export function canViewContact(viewer: Viewer, contact: ContactAccess): boolean {
	if (contact.householdId !== viewer.householdId) return false;
	if (contact.visibility === 'shared') return true;
	return contact.ownerId === viewer.id;
}

/** Only when its contact is visible (a private contact hides its whole subtree) and, if private, only to its author. */
export function canViewChildRecord(viewer: Viewer, record: ChildRecordAccess): boolean {
	if (!canViewContact(viewer, record.contact)) return false;
	if (record.visibility === 'private' && record.ownerId !== viewer.id) return false;
	return true;
}

/** A gift or outing idea that may be kept from the member whose own person it is for (docs/dev/02 §2.25.10, §2.27). */
export interface SurpriseAccess extends ChildRecordAccess {
	hiddenFromPerson: boolean;
	contactId: string;
}

/** As a child record, except one hidden from its person never reaches that member, unless they noted it themselves. */
export function canViewSurprise(
	viewer: Viewer,
	record: SurpriseAccess,
	viewerSelfContactId: string | null
): boolean {
	if (!canViewChildRecord(viewer, record)) return false;
	if (!record.hiddenFromPerson || record.ownerId === viewer.id) return true;
	return viewerSelfContactId === null || record.contactId !== viewerSelfContactId;
}

/** As `canViewGift` decides on it (docs/dev/02 §2.25.10). */
export interface GiftAccess extends ChildRecordAccess {
	hiddenFromRecipient: boolean;
	contactId: string;
	/** Everyone the idea it was noted with is for (docs/dev/02 §2.25.11); empty for a gift noted alone. */
	groupRecipientIds: readonly string[];
}

/** Visible as a surprise; one in a group is kept from each member its group is for. */
export function canViewGift(
	viewer: Viewer,
	{ hiddenFromRecipient, groupRecipientIds, ...gift }: GiftAccess,
	viewerSelfContactId: string | null
): boolean {
	const asSurprise = { ...gift, hiddenFromPerson: hiddenFromRecipient };
	if (!canViewSurprise(viewer, asSurprise, viewerSelfContactId)) return false;
	if (!hiddenFromRecipient || gift.ownerId === viewer.id || viewerSelfContactId === null)
		return true;
	return !groupRecipientIds.includes(viewerSelfContactId);
}

/** A household record hanging off no contact, such as a gift stock item (docs/dev/02 §2.25.17). */
export interface HouseholdRecordAccess {
	householdId: HouseholdId;
	/** `created_by`, its author. */
	ownerId: UserId;
	visibility: Visibility;
}

/** A stock item and the gifts taken from it, its pieces (§2.25.17). */
export interface StockItemAccess extends HouseholdRecordAccess {
	/** How many were bought, as stored. */
	count: number;
	pieces: readonly GiftAccess[];
}

/** How many of an item's pieces are gifts the viewer may not see: a surprise kept from them is not counted for them. */
export function hiddenStockPieces(
	viewer: Viewer,
	pieces: readonly GiftAccess[],
	viewerSelfContactId: string | null
): number {
	return pieces.filter((piece) => !canViewGift(viewer, piece, viewerSelfContactId)).length;
}

/** Same household and shared, or private and the viewer's own — and something of it left once the pieces hidden from them are not counted, so a box given away wholly as their surprises never shows. */
export function canViewStockItem(
	viewer: Viewer,
	item: StockItemAccess,
	viewerSelfContactId: string | null
): boolean {
	if (item.householdId !== viewer.householdId) return false;
	if (item.visibility === 'private' && item.ownerId !== viewer.id) return false;
	return item.count - hiddenStockPieces(viewer, item.pieces, viewerSelfContactId) > 0;
}

/** Removable by its author always and by an admin when shared, both seeing it first: an admin gains nothing on a private record (docs/dev/02 §2.10). */
export function canRemoveAuthored(remover: Remover, record: ChildRecordAccess): boolean {
	if (!canViewChildRecord(remover, record)) return false;
	if (record.ownerId === remover.id) return true;
	return remover.isAdmin && record.visibility === 'shared';
}

/** Only an admin who sees the person may delete them: it ends a record for good, and gives no power over another's private contact (docs/dev/02 §2.2). */
export function canDeleteContact(remover: Remover, contact: ContactAccess): boolean {
	return remover.isAdmin && canViewContact(remover, contact);
}

/** An admin who sees both, the delete rule (docs/dev/02 §2.2); whether the survivor keeps records in view is `mergeKeepsRecordsInView`'s question. */
export function canMergeContacts(
	remover: Remover,
	keep: ContactAccess,
	mergedAway: ContactAccess
): boolean {
	return canDeleteContact(remover, keep) && canDeleteContact(remover, mergedAway);
}

/** Its author alone, while they see it: an admin removes another's shared record but never rewrites it (docs/dev/02 §2.5). */
export function canEditAuthored(viewer: Viewer, record: ChildRecordAccess): boolean {
	return canViewChildRecord(viewer, record) && record.ownerId === viewer.id;
}

/** Only when the viewer sees both endpoints. */
export function canViewRelationship(
	viewer: Viewer,
	endpoints: { from: ContactAccess; to: ContactAccess }
): boolean {
	return canViewContact(viewer, endpoints.from) && canViewContact(viewer, endpoints.to);
}

/** Seeing the person is enough (docs/dev/02 §2.4, §2.7): there is no read-only member; the other end must be visible too, which `addRelationshipChecked` enforces. */
export function canAddRelationshipTo(viewer: Viewer, contact: ContactAccess): boolean {
	return canViewContact(viewer, contact);
}

/** A circle is shareable, scoped like a contact. */
export interface CircleAccess {
	householdId: HouseholdId;
	/** `created_by`, the member who owns the circle. */
	ownerId: UserId;
	visibility: Visibility;
}

export function canViewCircle(viewer: Viewer, circle: CircleAccess): boolean {
	if (circle.householdId !== viewer.householdId) return false;
	if (circle.visibility === 'shared') return true;
	return circle.ownerId === viewer.id;
}

/** Only when the viewer sees both its circle and its contact. */
export function canViewMembership(
	viewer: Viewer,
	membership: { circle: CircleAccess; contact: ContactAccess }
): boolean {
	return canViewCircle(viewer, membership.circle) && canViewContact(viewer, membership.contact);
}

/** A circle gallery photo (docs/dev/02 §2.4.2): it hangs off the circle, not a contact. */
export interface CirclePhotoAccess {
	/** `created_by`, who added the photo. */
	ownerId: UserId;
	visibility: Visibility;
	circle: CircleAccess;
}

/** The child-record rule with the circle as parent: only when its circle is visible and, if private, only to whoever added it. */
export function canViewCirclePhoto(viewer: Viewer, photo: CirclePhotoAccess): boolean {
	if (!canViewCircle(viewer, photo.circle)) return false;
	return photo.visibility === 'shared' || photo.ownerId === viewer.id;
}

/** `canRemoveAuthored` with the circle as parent: by whoever added it always, by an admin when shared; both must see it. */
export function canRemoveCirclePhoto(remover: Remover, photo: CirclePhotoAccess): boolean {
	if (!canViewCirclePhoto(remover, photo)) return false;
	if (photo.ownerId === remover.id) return true;
	return remover.isAdmin && photo.visibility === 'shared';
}

/** The authored rule with the circle as the record: by its creator always, by an admin when shared; a private circle is its creator's alone (docs/dev/03 §3.7). */
export function canDeleteCircle(remover: Remover, circle: CircleAccess): boolean {
	if (!canViewCircle(remover, circle)) return false;
	if (circle.ownerId === remover.id) return true;
	return remover.isAdmin && circle.visibility === 'shared';
}

/** It outlives what it describes (docs/dev/03 §activity_log), so it carries the affected record's visibility, and `actorId` is its author. */
export interface ActivityAccess {
	householdId: HouseholdId;
	/** `actor_id`, the member who did it. */
	actorId: UserId;
	visibility: Visibility;
}

/** Within its household when shared, else only to its actor. */
export function canViewActivity(viewer: Viewer, entry: ActivityAccess): boolean {
	if (entry.householdId !== viewer.householdId) return false;
	return entry.visibility === 'shared' || entry.actorId === viewer.id;
}

/** A member, as far as removing them goes (docs/dev/02 §2.1). */
export interface MemberAccess {
	id: UserId;
	householdId: HouseholdId;
	removed: boolean;
}

/** An admin removes any other current member of their household; nobody removes themselves, which keeps an admin in it. */
export function canRemoveMember(remover: Remover, member: MemberAccess): boolean {
	return (
		remover.isAdmin &&
		member.householdId === remover.householdId &&
		member.id !== remover.id &&
		!member.removed
	);
}

/** An admin restores any former member of their household; a removed member signs nobody in, so self-restore never arises. */
export function canRestoreMember(remover: Remover, member: MemberAccess): boolean {
	return (
		remover.isAdmin &&
		member.householdId === remover.householdId &&
		member.id !== remover.id &&
		member.removed
	);
}
