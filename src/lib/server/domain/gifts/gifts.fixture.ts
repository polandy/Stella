import type { PartialDate } from '../../../dates/partial-date';
import type { Viewer } from '../../access/visibility';
import type { Gift, GiftRepository } from './gifts';

// Keeps the adapter's rule (a private gift reaches only its author, a surprise never the member whose own person it is for) so the use-cases are seen relying on it.

/** `ownPeople`: a person's id, to the member whose own person it is. */
export function fakeGifts(
	birthOf: () => PartialDate | null,
	ownPeople: Map<string, string> = new Map()
): GiftRepository & { rows: Map<string, Gift> } {
	const rows = new Map<string, Gift>();
	const visible = (viewer: Viewer, gift: Gift) =>
		(gift.visibility === 'shared' || gift.createdBy === viewer.id) &&
		!(
			gift.hiddenFromRecipient &&
			gift.createdBy !== viewer.id &&
			ownPeople.get(gift.contactId) === viewer.id
		);
	return {
		rows,
		async insert(gift) {
			rows.set(gift.id, { ...gift });
		},
		async findVisibleTo(viewer, contactId, giftId) {
			const gift = rows.get(giftId);
			return gift && gift.contactId === contactId && visible(viewer, gift) ? { ...gift } : null;
		},
		async update(_household, gift) {
			rows.set(gift.id, { ...gift });
		},
		async remove(_household, giftId) {
			rows.delete(giftId);
		},
		async listRecipientsOf(_household, groupId) {
			return [...rows.values()].filter((g) => g.groupId === groupId);
		},
		async listForContactVisibleTo(viewer, contactId) {
			return [...rows.values()]
				.filter((g) => g.contactId === contactId && visible(viewer, g))
				.map((g) => ({ ...g, stockPhotoId: null }));
		},
		async listStoryPageForContactVisibleTo() {
			return [];
		},
		async listOpenIdeaWhensVisibleTo(viewer, contactIds) {
			return [...rows.values()]
				.filter((g) => g.state === 'idea' && contactIds.includes(g.contactId) && visible(viewer, g))
				.map((g) => ({
					contactId: g.contactId,
					when: g.when,
					whenCheckedOn: g.whenCheckedOn,
					createdAt: g.createdAt,
					birth: birthOf()
				}));
		},
		async listOpenIdeasVisibleTo(viewer) {
			return [...rows.values()]
				.filter((g) => g.state === 'idea' && visible(viewer, g))
				.map((g) => ({ ...g, contactName: g.contactId, avatarPhotoId: null, birth: birthOf() }));
		},
		async listPlannedVisibleTo(viewer) {
			return [...rows.values()]
				.filter((g) => (g.state === 'idea' || g.state === 'bought') && visible(viewer, g))
				.map((g) => ({ ...g, contactName: g.contactId, avatarPhotoId: null, birth: birthOf() }));
		},
		async listGivenByVisibleTo(viewer, giverId) {
			return [...rows.values()]
				.filter((g) => g.giverContactId === giverId && visible(viewer, g))
				.sort((a, b) => b.createdAt - a.createdAt)
				.map((g) => ({ ...g, contactName: g.contactId }));
		},
		async listGivenForOccasionVisibleTo() {
			throw new Error('not faked: listGivenForOccasionVisibleTo');
		},
		async listBoughtVisibleTo(viewer, contactIds) {
			return [...rows.values()]
				.filter(
					(g) => g.state === 'bought' && contactIds.includes(g.contactId) && visible(viewer, g)
				)
				.map((g) => ({
					id: g.id,
					contactId: g.contactId,
					title: g.title,
					giverContactId: g.giverContactId,
					giverIsHousehold: g.giverIsHousehold,
					giverLeftName: g.giverLeftName,
					giverName: g.giverName,
					coGivers: g.coGivers
				}));
		},
		async listStoredPlacesVisibleTo(viewer) {
			const latest = [...rows.values()]
				.filter((g) => g.storedAt !== null && visible(viewer, g))
				.sort((a, b) => b.updatedAt - a.updatedAt);
			return [...new Set(latest.map((g) => g.storedAt!))];
		}
	};
}
