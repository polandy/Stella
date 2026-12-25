import { error, fail, redirect } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/auth/guards.js';
import * as v from 'valibot';
import { GENDERS } from '#lib/people/gender.js';
import { JOB_EDITOR_PLACES } from '#lib/people/job.js';
import { editProfile, setGender } from '#lib/server/domain/contacts/profile.js';
import { getContact } from '#lib/server/domain/contacts/contacts.js';
import { InvalidAvatarError, setContactAvatar } from '#lib/server/domain/media/avatars.js';
import { dispatchCommand } from '#lib/server/domain/commands/dispatch.js';
import { ContactGoneError } from '#lib/server/domain/contacts/require-visible.js';
import { systemClock } from '#lib/server/clock.js';
import { ulidGenerator } from '#lib/server/id.js';
import { applyCommandFromForm, type CommandFormEdge } from '../../../_shared/command-form';
import { takenAtField } from '#lib/server/http/taken-at-field.js';
import { say, translator } from '#lib/server/i18n/say.js';
import type { Actions } from '../$types';

/** The description as the page posts it; trimming is the use-case's. */
const EditProfileSchema = v.object({
	description: v.optional(v.string())
});

/** Each name part may be emptied; the use-case refuses only a name with nothing left (docs/dev/02 §2.2); gender rides along, empty for none. */
const NamePartsSchema = v.object({
	firstName: v.pipe(v.string(), v.trim()),
	lastName: v.pipe(v.string(), v.trim()),
	nickname: v.pipe(v.string(), v.trim()),
	displayName: v.pipe(v.string(), v.trim()),
	formerName: v.pipe(v.string(), v.trim()),
	keepFormerName: v.boolean(),
	// Checked here, as setGender runs after the name is written and a refusal there would leave half the edit saved.
	gender: v.optional(v.union([v.picklist(GENDERS), v.literal('')]))
});

/** `place` says which of the two job editors posted, so only it reopens on a refusal. */
const JobSchema = v.object({
	place: v.picklist(JOB_EDITOR_PLACES),
	jobTitle: v.string(),
	company: v.string()
});

/** A person out of the member's sight is a page not found. */
const PERSON_FORM: CommandFormEdge = {
	fieldErrors: {},
	couldNotSave: 'errors.form.checkAndRetry',
	isGone: (err) => err instanceof ContactGoneError
};

/** The hero: name and gender, description, face, and the job among the facts (docs/dev/02 §2.2). */
export const profileActions = {
	// The hero's description, edited in place; the name has its own editor (docs/dev/02 §2.2).
	editProfile: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		const form = await request.formData();
		const parsed = v.safeParse(EditProfileSchema, {
			description: form.get('description') || undefined
		});
		if (!parsed.success) throw error(400, say(locals, 'errors.form.checkAndRetry'));

		const saved = await editProfile(locals.services.people.contactDeps, viewer, params.id, {
			description: parsed.output.description ?? null
		});
		if (!saved) throw error(404, say(locals, 'errors.contact.notFound'));

		throw redirect(303, `/contacts/${params.id}`);
	},

	// The whole name — parts, *Shown as* and gender — from the one editor behind the name (docs/dev/02 §2.2).
	editNameParts: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		const form = await request.formData();
		const parsed = v.safeParse(NamePartsSchema, {
			firstName: form.get('firstName') ?? '',
			lastName: form.get('lastName') ?? '',
			nickname: form.get('nickname') ?? '',
			displayName: form.get('displayName') ?? '',
			formerName: form.get('formerName') ?? '',
			keepFormerName: form.get('keepFormerName') === 'on',
			// Absent from a form older than the field: the gender is then left as it is.
			gender: form.get('gender') ?? undefined
		});
		if (!parsed.success)
			return fail(400, { namePartsError: say(locals, 'errors.contact.namePartsInvalid') });

		const { gender, ...nameParts } = parsed.output;
		const outcome = await dispatchCommand(
			locals.services.offline.commandDeps,
			{ userId: viewer.id, householdId: viewer.householdId, locale: locals.locale },
			{
				id: ulidGenerator.next(),
				type: 'contact.editName',
				payload: { contactId: params.id, ...nameParts },
				issuedAt: systemClock.now()
			}
		);
		if (outcome.status !== 'applied') {
			if (outcome.status === 'refused' && outcome.error instanceof ContactGoneError)
				throw error(404, say(locals, 'errors.contact.notFound'));
			return fail(400, {
				namePartsError:
					outcome.status === 'refused'
						? outcome.reason(translator(locals))
						: say(locals, 'errors.contact.namePartsInvalid')
			});
		}
		// After the name, so a refused name leaves the gender as it was too.
		if (gender !== undefined)
			await setGender(locals.services.people.contactDeps, viewer, params.id, gender || null);
		throw redirect(303, `/contacts/${params.id}`);
	},

	// Job title and company from the profile's one job editor, saved together (docs/dev/02 §2.2).
	setJob: async ({ request, params, locals }) => {
		requireViewer(locals);

		const form = await request.formData();
		const parsed = v.safeParse(JobSchema, {
			place: form.get('place') ?? 'profile',
			jobTitle: form.get('jobTitle') ?? '',
			company: form.get('company') ?? ''
		});
		if (!parsed.success)
			return fail(400, {
				jobError: say(locals, 'errors.form.checkAndRetry'),
				jobErrorAt: 'profile' as const
			});
		const { place, ...job } = parsed.output;
		return applyCommandFromForm(
			locals,
			form,
			'contact.setJob',
			job,
			PERSON_FORM,
			{ contactId: params.id, back: `/contacts/${params.id}` },
			(message, status) => {
				if (status === 404) throw error(404, message);
				return fail(400, { jobError: message, jobErrorAt: place });
			}
		);
	},

	setAvatar: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);

		const contact = await getContact(locals.services.people.contactDeps, viewer, params.id);
		if (!contact) throw error(404, say(locals, 'errors.contact.notFound'));

		const form = await request.formData();
		const image = form.get('image');
		const thumb = form.get('thumb');
		if (!(image instanceof File) || !(thumb instanceof File)) {
			return fail(400, { avatarError: say(locals, 'errors.image.chooseOne') });
		}

		const upload = {
			image: new Uint8Array(await image.arrayBuffer()),
			thumb: new Uint8Array(await thumb.arrayBuffer()),
			width: Number(form.get('width')),
			height: Number(form.get('height')),
			takenAt: takenAtField(form)
		};

		try {
			await setContactAvatar(
				locals.services.media.avatarDeps,
				{ userId: viewer.id, householdId: viewer.householdId },
				params.id,
				upload
			);
		} catch (err) {
			if (err instanceof InvalidAvatarError)
				return fail(400, { avatarError: err.phrase(translator(locals)) });
			throw err;
		}

		throw redirect(303, `/contacts/${params.id}`);
	}
} satisfies Actions;
