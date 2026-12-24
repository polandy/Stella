import * as v from 'valibot';
import { fromFormData } from '#lib/commands/form-data.js';
import { GiftMarkGivenSchema } from '#lib/commands/gift-todo-payloads.js';
import { QUICK_IDEA_TITLE_MAX, readQuickIdea } from '#lib/gifts/quick-idea.js';
import { say } from '#lib/server/i18n/say.js';
import { fail } from '@sveltejs/kit';
import { todayFor } from '#lib/dates/today.js';
import { christmasFrom, ideaListGroups } from '#lib/gifts/idea-list.js';
import { listViewOf } from '#lib/gifts/list-view-preference.js';
import { occasionPanelOf } from '#lib/gifts/occasion-overview.js';
import { withSomethingFree } from '#lib/gifts/stock.js';
import { listStock } from '#lib/server/domain/gifts/stock.js';
import { requireViewer } from '#lib/server/auth/guards.js';
import { systemClock } from '#lib/server/clock.js';
import { readGiftGroups } from '#lib/server/domain/gifts/gift-group-follow-up.js';
import { membersOwnPeopleOf } from '#lib/server/domain/gifts/giver.js';
import { listOpenIdeas } from '#lib/server/domain/gifts/gifts.js';
import { listPlanned } from '#lib/server/domain/gifts/planned.js';
import { giverViewOf } from '#lib/gifts/giver.js';
import { householdGivers } from '#lib/gifts/giver-suggestions.js';
import { plannedGift, recordable } from '#lib/gifts/record-given.js';
import { authorNames } from '#lib/server/domain/household/members.js';
import { applyGiftCommand, boughtOf, occasionOf, textOf } from '../_shared/gift-commands';
import { birthdaysAhead, giftOccasions } from '../_shared/gift-occasions';
import { recordGivenFromForm } from '../_shared/gift-record';
import { occasionListActions } from '../_shared/occasion-list';
import { christmasOf } from './christmas';
import { openIdeaView } from './idea-view';
import type { Actions, PageServerLoad } from './$types';

// Every open idea, one group per person, next occasion first (docs/dev/02 §2.25.6); only giving happens here, the rest stays on the Gifts card.

export const load: PageServerLoad = async ({ locals, url }) => {
	const viewer = requireViewer(locals);
	const [ideas, planned, dateSources, nameOfAuthor, stock] = await Promise.all([
		listOpenIdeas(locals.services.gifts.giftDeps, viewer),
		listPlanned(locals.services.gifts.giftDeps, viewer),
		locals.services.records.importantDates.listSourcesVisibleTo(viewer),
		authorNames(locals.services.household.memberDeps, viewer.householdId),
		listStock(locals.services.gifts.stockDeps, viewer)
	]);
	const groupIds = [...new Set(ideas.flatMap((idea) => (idea.groupId ? [idea.groupId] : [])))];
	const groups = (await readGiftGroups(locals.services.gifts.giftGroupDeps, viewer, groupIds)).map(
		({ group, gifts }) => ({
			id: group.id,
			members: gifts.map((gift) => ({ contactId: gift.contactId, name: gift.contactName }))
		})
	);
	// The Gifts card's set: the members' own people and their children (§2.25.12).
	const [memberPeople, { graph }] = await Promise.all([
		membersOwnPeopleOf(locals.services.gifts.giftDeps, {
			userId: viewer.id,
			householdId: viewer.householdId
		}),
		locals.services.relationships.familyReadDeps.family.loadVisibleGraphWithKinship(viewer)
	]);
	const householdIds = new Set(householdGivers(memberPeople, graph).map((giver) => giver.id));
	const today = todayFor(systemClock);
	const ahead = birthdaysAhead(dateSources, today);
	const occasions = giftOccasions(planned, ahead, today);
	const christmas = await christmasOf(
		locals.services,
		viewer,
		locals.locale,
		today,
		occasions,
		householdIds
	);
	const ideaGroups = ideaListGroups(
		ideas.map((idea) => openIdeaView(idea, viewer.id, nameOfAuthor, groups, householdIds)),
		ahead,
		today
	);
	return {
		// The coming Christmas Eve is the card's, not a day of the list below it.
		christmas,
		// Judged on every day with a gift, the Eve too: an idea is undated only when no day holds it.
		occasionPanel: occasionPanelOf(occasions.length, ideaGroups.length),
		today,
		viewerId: viewer.id,
		// The view a tab link named (`?view=occasion`), else the member's habit decides in the browser.
		view: listViewOf(url.searchParams.get('view')),
		// The Stock tab's number: items with a piece still free (§2.25.17).
		stockFree: withSomethingFree(stock),
		// What *Nachtragen…* may tick (§2.25.14).
		planned: planned
			.map((gift) =>
				plannedGift(
					{ ...gift, giver: giverViewOf(gift) },
					{ id: gift.contactId, name: gift.contactName },
					gift.birth,
					today
				)
			)
			.filter((gift) => recordable(gift, today)),
		// Every recipient under each occasion, bought ones too (§2.25.6).
		occasions: occasions.filter((occasion) => occasion.on !== christmas.eve),
		groups: ideaGroups
	};
};

export const actions = {
	...occasionListActions('/gifts?view=occasion'),

	/** *Mark as given* on the list: the person comes with the form, the access layer checks it. */
	markGiftGiven: async ({ request, locals }) => {
		const form = await request.formData();
		return applyGiftCommand(
			locals,
			form,
			'gift.markGiven',
			{ ...fromFormData(GiftMarkGivenSchema, form), occasion: occasionOf(form) },
			'giftRowError',
			{ contactId: textOf(form, 'contactId') ?? '', back: '/gifts' }
		);
	},

	/** *Nachtragen…* for everyone (§2.25.14): each gift names its person, the access layer checks each. */
	recordGifts: async ({ request, locals }) =>
		recordGivenFromForm(locals, await request.formData(), '/gifts'),

	/** One field on the Christmas card (§2.25.18): an idea for Christmas, answered in place so its toast can take it back. */
	addIdea: async ({ request, locals }) => {
		const form = await request.formData();
		const idea = readQuickIdea(form);
		if (!idea.ok) {
			const message =
				idea.error === 'person'
					? say(locals, 'errors.gift.needRecipient')
					: textOf(form, 'title')?.trim()
						? say(locals, 'gifts.christmas.ideaTooLong', { max: QUICK_IDEA_TITLE_MAX })
						: say(locals, 'gifts.christmas.ideaMissing');
			return fail(400, { ideaError: { contactId: textOf(form, 'contactId') ?? '', message } });
		}
		return applyGiftCommand(
			locals,
			form,
			'gift.add',
			{
				state: 'idea',
				title: idea.title,
				visibility: 'shared',
				// Filed under the coming Eve, so it stands on the card even where a birthday comes first.
				when: { kind: 'on_date', on: christmasFrom(todayFor(systemClock)).date }
			},
			'giftError',
			{
				contactId: idea.contactId,
				back: '/gifts',
				reply: (result) => ({
					ideaAdded: {
						contactId: idea.contactId,
						giftId: v.parse(v.object({ giftId: v.string() }), result).giftId
					}
				})
			}
		);
	},

	/** Undo of `addIdea`: the one idea it made leaves again. */
	removeIdea: async ({ request, locals }) => {
		const form = await request.formData();
		return applyGiftCommand(
			locals,
			form,
			'gift.remove',
			{ giftId: textOf(form, 'giftId') ?? '' },
			'giftRowError',
			{ contactId: textOf(form, 'contactId') ?? '', back: '/gifts' }
		);
	},

	/** *Bought* on the list (§2.25.9): the idea leaves it, and its toast takes it back. */
	markGiftBought: async ({ request, locals }) => {
		const form = await request.formData();
		return applyGiftCommand(locals, form, 'gift.markBought', boughtOf(form), 'giftRowError', {
			contactId: textOf(form, 'contactId') ?? '',
			back: '/gifts'
		});
	}
} satisfies Actions;
