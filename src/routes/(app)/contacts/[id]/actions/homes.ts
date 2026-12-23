import { error, fail, redirect } from '@sveltejs/kit';
import * as v from 'valibot';
import { requireViewer } from '#lib/server/auth/guards.js';
import { ContactGoneError } from '#lib/server/domain/contacts/require-visible.js';
import {
	HomeGoneError,
	leaveHome,
	shareAddress,
	type SharedAddress
} from '#lib/server/domain/homes/homes.js';
import { readCommand } from '#lib/server/commands/parse.js';
import { dispatchCommand } from '#lib/server/domain/commands/dispatch.js';
import { fromFormData } from '#lib/commands/form-data.js';
import { HomeChangeLineSchema } from '#lib/commands/person-payloads.js';
import { systemClock } from '#lib/server/clock.js';
import { ulidGenerator } from '#lib/server/id.js';
import { say, translator } from '#lib/server/i18n/say.js';
import type { Actions, RequestEvent } from '../$types';

// A shared home (docs/dev/02 §2.2): each waits for a connection, like editing a field (§2.18).

/** `field:<id>` or `home:<id>` — which of the person's addresses is being shared. */
const AddressSchema = v.pipe(
	v.string(),
	v.regex(/^(field|home):.+$/),
	v.transform((raw): SharedAddress => {
		const [source, id] = [raw.slice(0, raw.indexOf(':')), raw.slice(raw.indexOf(':') + 1)];
		return source === 'field' ? { field: id } : { home: id };
	})
);

const ShareSchema = v.object({
	address: AddressSchema,
	withIds: v.pipe(v.array(v.pipe(v.string(), v.minLength(1))), v.minLength(1)),
	// Present once the editor has asked about the addresses that differ.
	decided: v.boolean(),
	replace: v.array(v.string())
});

const strings = (form: FormData, name: string) =>
	form.getAll(name).filter((value): value is string => typeof value === 'string');

/** A person or a home gone in the meantime: the page is reloaded with the reason. */
function gone(locals: RequestEvent['locals'], err: unknown): never {
	if (err instanceof ContactGoneError) throw error(404, say(locals, 'errors.contact.notFound'));
	if (err instanceof HomeGoneError) throw error(404, err.phrase(translator(locals)));
	throw err;
}

export const homeActions = {
	shareAddress: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);
		const form = await request.formData();
		const parsed = v.safeParse(ShareSchema, {
			address: form.get('address'),
			withIds: strings(form, 'withIds'),
			decided: form.has('decided'),
			replace: strings(form, 'replace')
		});
		if (!parsed.success) return fail(400, { homeError: say(locals, 'errors.home.pickSomeone') });

		const { address, withIds, decided, replace } = parsed.output;
		const outcome = await shareAddress(locals.services.records.homeDeps, viewer, {
			contactId: params.id,
			address,
			withIds,
			replace: decided ? replace : null
		}).catch((err: unknown) => gone(locals, err));

		if (outcome.status === 'decide') {
			// Nothing was written: the address's editor asks which of these to replace, then sends again.
			return fail(409, {
				homeDecide: { address: String(form.get('address')), withIds, addresses: outcome.addresses }
			});
		}
		throw redirect(303, `/contacts/${params.id}`);
	},

	changeHomeLine: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);
		const form = await request.formData();
		const { label, ...change } = fromFormData(HomeChangeLineSchema, form);
		const reading = readCommand({
			id: ulidGenerator.next(),
			type: 'home.changeLine',
			payload: { scope: 'everyone', ...change, label: label ?? null, contactId: params.id },
			issuedAt: systemClock.now()
		});
		if (!reading.ok || reading.command.type !== 'home.changeLine')
			return fail(400, { homeError: say(locals, 'errors.field.needValue') });

		const outcome = await dispatchCommand(
			locals.services.offline.commandDeps,
			{ userId: viewer.id, householdId: viewer.householdId, locale: locals.locale },
			reading.command
		);
		if (outcome.status !== 'applied') {
			if (outcome.status === 'refused' && outcome.error) return gone(locals, outcome.error);
			return fail(400, { homeError: say(locals, 'errors.field.needValue') });
		}
		// The toast says how many people's address this changed.
		return { homeChangedFor: outcome.result.changedFor };
	},

	/** *Moved out*, for this person or — from the × on their chip — for someone living with them. */
	leaveHome: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);
		const form = await request.formData();
		const homeId = form.get('homeId');
		const contactId = form.get('contactId') ?? params.id;
		if (typeof homeId !== 'string' || typeof contactId !== 'string') return fail(400, {});

		await leaveHome(locals.services.records.homeDeps, viewer, { contactId, homeId }).catch(
			(err: unknown) => gone(locals, err)
		);
		throw redirect(303, `/contacts/${params.id}`);
	}
} satisfies Actions;
