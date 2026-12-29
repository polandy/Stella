import { fail, redirect } from '@sveltejs/kit';
import { giftGroupPayload } from '#lib/components/gifts/gift-group-command.js';
import { todayFor } from '#lib/dates/today.js';
import { groupLanding } from '#lib/gifts/group-form.js';
import { contactSectionPath } from '#lib/people/sections.js';
import { requireViewer } from '#lib/server/auth/guards.js';
import { systemClock } from '#lib/server/clock.js';
import { readCommand } from '#lib/server/commands/parse.js';
import { dispatchCommand } from '#lib/server/domain/commands/dispatch.js';
import { householdGiversOf } from '#lib/server/domain/gifts/giver.js';
import { readGroupShortcuts } from '#lib/server/domain/gifts/group-shortcuts.js';
import { peopleToKeepFrom } from '#lib/server/domain/shared/idea-on-person.js';
import { say, translator } from '#lib/server/i18n/say.js';
import { ulidGenerator } from '#lib/server/id.js';
import type { Actions, PageServerLoad } from './$types';

// `?for=` names the person it was opened from — ticked, and the source of the shortcuts (docs/dev/02 §2.25.11).

export const load: PageServerLoad = async ({ locals, url }) => {
	const viewer = requireViewer(locals);
	const anchorId = url.searchParams.get('for');
	const [shortcuts, keptFrom, householdGivers] = await Promise.all([
		anchorId === null
			? []
			: readGroupShortcuts(locals.services.gifts.giftGroupShortcutDeps, viewer, anchorId),
		peopleToKeepFrom(locals.services.gifts.giftDeps.ownPeople, viewer),
		householdGiversOf(locals.services.gifts.giftDeps, viewer)
	]);
	return { today: todayFor(systemClock), anchorId, shortcuts, keptFrom, householdGivers };
};

export const actions = {
	add: async ({ request, locals }) => {
		const viewer = requireViewer(locals);
		const form = await request.formData();
		const payload = giftGroupPayload(form);
		if (payload === null) {
			const titled = String(form.get('title') ?? '').trim().length > 0;
			return fail(400, {
				giftError: say(locals, titled ? 'errors.giftGroup.recipients' : 'errors.gift.needTitle')
			});
		}
		const reading = readCommand({
			id: form.get('commandId') || ulidGenerator.next(),
			type: 'giftGroup.add',
			payload,
			issuedAt: systemClock.now()
		});
		if (!reading.ok) return fail(400, { giftError: say(locals, 'errors.command.malformed') });
		const actor = { userId: viewer.id, householdId: viewer.householdId, locale: locals.locale };
		const outcome = await dispatchCommand(
			locals.services.offline.commandDeps,
			actor,
			reading.command
		);
		if (outcome.status === 'refused')
			return fail(400, { giftError: outcome.reason(translator(locals)) });
		if (outcome.status !== 'applied')
			return fail(400, { giftError: say(locals, 'errors.gift.couldNotSave') });
		const anchorId = form.get('for');
		const landing = groupLanding(
			payload.recipients,
			typeof anchorId === 'string' ? anchorId : null
		);
		throw redirect(303, contactSectionPath(landing, 'gifts'));
	}
} satisfies Actions;
