import { error, redirect } from '@sveltejs/kit';
import { requireRemover, requireUser, requireViewer } from '#lib/server/auth/guards.js';
import { parseProposePairs } from '#lib/people/propose.js';
import { getContact } from '#lib/server/domain/contacts/contacts.js';
import { contactSectionPath, sectionForLegacyTab } from '#lib/people/sections.js';
import { say, translator } from '#lib/server/i18n/say.js';
import { aheadSection } from './ahead-section';
import { nameLookup } from './story-view';
import { peopleNamedIn, type PersonViewContext } from './person-view';
import { REVIEW_PARAM } from './review-path';
import { readPersonPage } from './read-person-page';
import { giftsSection } from './sections/gifts';
import { headSection } from './sections/head';
import type { SectionInput } from './sections/input';
import { mentionsSection } from './sections/mentions';
import { photosSection } from './sections/photos';
import { planningSection } from './sections/planning';
import { relationshipsSection } from './sections/relationships';
import { storySection } from './sections/story';
import type { PageServerLoad } from './$types';

// The page is the sum of its section modules in `./sections/`; the ones below the head that nothing else on the page needs are promises the page does not wait for.
export const load = (async ({ locals, params, url }) => {
	const user = requireUser(locals);
	const viewer = requireViewer(locals);
	// Whether *Remove* shows on someone else's note turns on the role (docs/dev/03 §3.7).
	const remover = requireRemover(locals);

	// An old `?tab=` link gets the card it meant (docs/dev/05 §5.5); after the sign-in check, so it cannot bounce a signed-out reader elsewhere.
	const legacy = sectionForLegacyTab(url.searchParams.get('tab'));
	if (legacy) throw redirect(302, contactSectionPath(params.id, legacy));

	const contact = await getContact(locals.services.people.contactDeps, viewer, params.id);
	// 404 for both "missing" and "not visible to you" — never reveal existence.
	if (!contact) throw error(404, say(locals, 'errors.contact.notFound'));

	const reviewOpen = url.searchParams.has(REVIEW_PARAM);
	const proposeFor = url.searchParams.get('propose');
	const read = await readPersonPage(locals.services, viewer, params.id, {
		reviewOpen,
		proposeFor: parseProposePairs(proposeFor)
	});
	const ctx: PersonViewContext = {
		viewerId: viewer.id,
		// The visible graph includes archived people, so a written mention keeps its name (docs/dev/02 §2.2).
		nameOf: nameLookup(peopleNamedIn(read.family.graph)),
		nameOfAuthor: read.nameOfAuthor
	};
	const input: SectionInput = {
		read,
		ctx,
		contact,
		person: {
			householdId: contact.householdId,
			ownerId: contact.createdBy,
			visibility: contact.visibility
		},
		viewer,
		user,
		remover
	};
	const t = translator(locals);
	const { services } = locals;

	const [story, photos, relationships, ahead] = await Promise.all([
		storySection(input, services),
		photosSection(input, services),
		relationshipsSection(input, { url, reviewOpen, proposeFor }, t),
		aheadSection(input, services)
	]);

	return {
		...headSection(input, t),
		...story,
		...giftsSection(input),
		...planningSection(input),
		...ahead,
		...photos,
		...relationships,
		...mentionsSection(services, viewer, params.id, ctx)
	};
}) satisfies PageServerLoad;
