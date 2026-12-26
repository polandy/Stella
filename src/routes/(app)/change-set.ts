import { fail, type RequestEvent } from '@sveltejs/kit';
import * as v from 'valibot';
import { CommandIdSchema } from '#lib/commands/payload-fields.js';
import { requireRemover, requireViewer } from '#lib/server/auth/guards.js';
import { parseCommand } from '#lib/server/commands/parse.js';
import {
	applyChangeSet,
	MAX_CHANGE_SET_ITEMS,
	undoChangeSet
} from '#lib/server/domain/change-sets/change-sets.js';
import { dispatchCommand } from '#lib/server/domain/commands/dispatch.js';
import { CountsChangedError } from '#lib/server/domain/contacts/remove-contact.js';
import { countsValue } from '#lib/commands/record-counts.js';
import { say, translator } from '#lib/server/i18n/say.js';

// Home's change sets (docs/dev/02 §2.28.5): only online, so nothing here goes to the outbox.

const CommandSchema = v.pipe(
	v.unknown(),
	v.rawTransform(({ dataset, addIssue, NEVER }) => {
		const command = parseCommand(dataset.value);
		if (command) return command;
		addIssue();
		return NEVER;
	})
);

const UndoSchema = v.object({ id: CommandIdSchema });

const ApplySchema = v.object({
	id: CommandIdSchema,
	items: v.pipe(
		v.string(),
		v.parseJson(),
		v.array(
			v.object({
				command: CommandSchema,
				expect: v.nullable(v.string()),
				as: v.optional(v.string())
			})
		),
		v.maxLength(MAX_CHANGE_SET_ITEMS)
	)
});

function actorOf(locals: App.Locals) {
	const viewer = requireViewer(locals);
	return { userId: viewer.id, householdId: viewer.householdId, locale: locals.locale };
}

const unread = (locals: App.Locals) =>
	fail(400, { changeSetError: say(locals, 'errors.command.malformed') });

export async function applyChangeSetAction({ request, locals }: RequestEvent) {
	const actor = actorOf(locals);
	const form = await request.formData();
	const sent = v.safeParse(ApplySchema, { id: form.get('id'), items: form.get('items') });
	if (!sent.success) return unread(locals);
	const outcome = await applyChangeSet(
		locals.services.changeSets.changeSetDeps,
		actor,
		sent.output
	);
	if (outcome.status !== 'refused') return outcome;
	return { ...outcome, reason: outcome.reason(translator(locals)) };
}

export async function undoChangeSetAction({ request, locals }: RequestEvent) {
	const actor = actorOf(locals);
	const form = await request.formData();
	const sent = v.safeParse(UndoSchema, { id: form.get('id') });
	if (!sent.success) return unread(locals);
	const outcome = await undoChangeSet(locals.services.changeSets.changeSetDeps, actor, sent.output);
	if (outcome.status === 'refused')
		return fail(409, { changeSetError: outcome.reason(translator(locals)) });
	return { undone: true, kept: outcome.kept };
}

const AloneSchema = v.object({
	id: CommandIdSchema,
	command: v.pipe(v.string(), v.parseJson(), CommandSchema)
});

/** Applies the one command that can go into no set (docs/dev/02 §2.28.14), answering as a set would. */
export async function applyAloneAction({ request, locals }: RequestEvent) {
	const { isAdmin } = requireRemover(locals);
	const actor = { ...actorOf(locals), isAdmin };
	const form = await request.formData();
	const sent = v.safeParse(AloneSchema, { id: form.get('id'), command: form.get('command') });
	if (!sent.success) return unread(locals);
	const { id, command } = sent.output;
	if (command.type !== 'contact.remove' && command.type !== 'contact.merge') return unread(locals);
	// Without the counts nothing says what the member was shown.
	if (!command.payload.counts) return unread(locals);
	const refused = (reason: string) => ({ status: 'refused' as const, index: 0, reason });
	if (!isAdmin) return refused(say(locals, 'assistant.adminOnly'));
	const goes =
		command.type === 'contact.merge' ? command.payload.mergedId : command.payload.contactId;
	if (goes === locals.user?.selfContactId) return refused(say(locals, 'errors.member.notYourself'));
	const outcome = await dispatchCommand(locals.services.offline.commandDeps, actor, {
		...command,
		id
	});
	switch (outcome.status) {
		case 'applied':
			return { status: 'applied' as const, changeSetId: id };
		case 'busy':
			return fail(409, { changeSetError: say(locals, 'composer.alreadySending') });
		case 'refused':
			return outcome.error instanceof CountsChangedError
				? {
						status: 'stale' as const,
						items: [{ index: 0, current: countsValue(outcome.error.counts) }]
					}
				: refused(outcome.reason(translator(locals)));
	}
}
