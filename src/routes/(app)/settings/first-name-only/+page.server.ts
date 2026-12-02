import { error, fail } from '@sveltejs/kit';
import { requireUser, requireViewer } from '#lib/server/auth/guards.js';
import * as v from 'valibot';
import { describeContact, EmptyDescriptionError } from '#lib/server/domain/contacts/profile.js';
import { listContacts } from '#lib/server/domain/contacts/directory.js';
import { contextOfPeople } from '#lib/server/domain/contacts/person-context.js';
import { say, translator } from '#lib/server/i18n/say.js';
import { isKnownByAFirstNameOnly, suggestedDescription } from '#lib/people/namesakes.js';
import type { Actions, PageServerLoad } from './$types';
import { systemClock } from '#lib/server/clock.js';
import { todayFor } from '#lib/dates/today.js';

// People known by a first name only (docs/dev/02 §2.2.3), archived left out; a prefilled description is worded for everyone (*Sibling of Andy Brunner*, never *Your sibling*).

export const load: PageServerLoad = async ({ locals }) => {
	const user = requireUser(locals);
	const viewer = requireViewer(locals);
	const [everyone, touches] = await Promise.all([
		listContacts(locals.services.people.contactDirectoryDeps, viewer),
		locals.services.household.attention.listLastTouchedVisibleTo(viewer)
	]);
	const today = todayFor(systemClock);
	const firstNameOnly = everyone.filter(isKnownByAFirstNameOnly);
	// Read here, not from the shell, which holds it for namesakes only: someone with no namesake still deserves a suggestion from their links.
	const peopleContext = await contextOfPeople(locals.services.people.personContextDeps, viewer, {
		people: firstNameOnly,
		selfContactId: user.selfContactId,
		today
	});
	const t = translator(locals);
	// When they were last written about is what tells a Thomas worth keeping from one met once.
	const lastTouchedOn = new Map(touches.map((t) => [t.contactId, t.lastTouchedOn]));
	return {
		people: firstNameOnly.map((c) => ({
			...c,
			lastTouchedOn: lastTouchedOn.get(c.id) ?? null,
			suggestion: suggestedDescription(t, everyone, peopleContext[c.id])
		})),
		today
	};
};

const DescribeSchema = v.object({
	id: v.pipe(v.string(), v.minLength(1)),
	description: v.string()
});

export const actions: Actions = {
	describe: async ({ request, locals }) => {
		const viewer = requireViewer(locals);
		const parsed = v.safeParse(DescribeSchema, Object.fromEntries(await request.formData()));
		if (!parsed.success) throw error(400, say(locals, 'errors.contact.emptyDescription'));

		try {
			const saved = await describeContact(
				locals.services.people.contactDeps,
				viewer,
				parsed.output.id,
				parsed.output.description
			);
			if (!saved) throw error(404, say(locals, 'errors.contact.notFound'));
		} catch (err) {
			if (err instanceof EmptyDescriptionError)
				return fail(400, {
					describeError: err.phrase(translator(locals)),
					describedId: parsed.output.id
				});
			throw err;
		}
		// The reloaded list no longer has them.
		return { described: parsed.output.id };
	}
};
