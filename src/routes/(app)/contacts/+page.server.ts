import { requireViewer } from '#lib/server/auth/guards.js';
import {
	countArchivedContacts,
	listArchivedContacts,
	listContacts
} from '#lib/server/domain/contacts/directory.js';
import { listContactsByTag, listTags } from '#lib/server/domain/tags/tag-lists.js';
import { readSurnameHelp } from '#lib/server/domain/contacts/last-names.js';
import { lastNameActions } from '../_shared/last-names-actions';
import type { Actions, PageServerLoad } from './$types';
import { systemClock } from '#lib/server/clock.js';
import { todayFor } from '#lib/dates/today.js';

// The last-written day is a scoped read, so a private entry the viewer may not see never dates anyone (docs/dev/02 §2.2).

export const load: PageServerLoad = async ({ locals, url }) => {
	const viewer = requireViewer(locals);
	const activeTag = url.searchParams.get('tag');
	// `?archived` is its own view: archived people are not among the tag chips' people.
	const showArchived = url.searchParams.has('archived');

	// Counted either way, as a chip leading to an empty room is worse than none.
	const [tags, archivedCount, contacts, touches, surnameHelp] = await Promise.all([
		listTags(locals.services.records.tagListDeps, viewer.householdId),
		countArchivedContacts(locals.services.people.contactDirectoryDeps, viewer),
		showArchived
			? listArchivedContacts(locals.services.people.contactDirectoryDeps, viewer)
			: activeTag
				? listContactsByTag(locals.services.records.tagListDeps, viewer, activeTag)
				: listContacts(locals.services.people.contactDirectoryDeps, viewer),
		locals.services.household.attention.listLastTouchedVisibleTo(viewer),
		readSurnameHelp(locals.services.people.surnameReviewDeps, viewer, null)
	]);
	const lastTouchedOn = new Map(touches.map((t) => [t.contactId, t.lastTouchedOn]));

	return {
		// What a row shows and the filter searches (`#lib/people/directory.js`), not the whole record.
		contacts: contacts.map((c) => ({
			id: c.id,
			displayName: c.displayName,
			firstName: c.firstName,
			lastName: c.lastName,
			nickname: c.nickname,
			formerName: c.formerName,
			description: c.description,
			jobTitle: c.jobTitle,
			company: c.company,
			avatarPhotoId: c.avatarPhotoId,
			visibility: c.visibility,
			lastTouchedOn: lastTouchedOn.get(c.id) ?? null
		})),
		archivedCount,
		showArchived,
		tags,
		// Otherwise a tag left in the URL claims a filter that is not applied.
		activeTag: showArchived ? null : activeTag,
		today: todayFor(systemClock),
		// Whom a last name set here is offered on to (docs/dev/02 §2.2.4.5).
		passOn: surnameHelp.passOn
	};
};

/* *Select* → *Set last name* (docs/dev/02 §2.2.4.3), the one batch write. */
export const actions: Actions = { ...lastNameActions };
