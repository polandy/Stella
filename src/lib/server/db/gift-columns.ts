import { giverNameVisibleTo } from '../access/query-scoping';
import type { Viewer } from '../access/visibility';
import { gift } from './schema';

/** A whole gift as the domain reads it; the query joins its person. */
export const columns = {
	id: gift.id,
	contactId: gift.contactId,
	createdBy: gift.createdBy,
	visibility: gift.visibility,
	hiddenFromRecipient: gift.hiddenFromRecipient,
	state: gift.state,
	title: gift.title,
	note: gift.note,
	url: gift.url,
	givenOn: gift.givenOn,
	occasion: gift.occasion,
	whenKind: gift.whenKind,
	whenOn: gift.whenOn,
	whenAge: gift.whenAge,
	whenCheckedOn: gift.whenCheckedOn,
	groupId: gift.groupId,
	giverContactId: gift.giverContactId,
	giverIsHousehold: gift.giverIsHousehold,
	giverLeftName: gift.giverLeftName,
	storedAt: gift.storedAt,
	value: gift.value,
	stockItemId: gift.stockItemId,
	createdAt: gift.createdAt,
	updatedAt: gift.updatedAt
};

/** With its giver's name, where the viewer may see that person. */
export const columnsFor = (viewer: Viewer) => ({
	...columns,
	giverName: giverNameVisibleTo(viewer, gift.giverContactId)
});
