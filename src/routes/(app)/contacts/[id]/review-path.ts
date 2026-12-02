import { contactSectionPath } from '#lib/people/sections.js';

// The review hangs on the URL so it survives a reload and a confirmed row (docs/dev/02 §2.4.1); declined claims come with it, so a *no* is never out of reach.
export const REVIEW_PARAM = 'review';

/** The person page with the review panel open, back at the relationships card. */
export const reviewPath = (contactId: string) =>
	contactSectionPath(contactId, 'relationships', REVIEW_PARAM);
