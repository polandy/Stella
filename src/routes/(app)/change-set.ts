import { fail, type RequestEvent } from '@sveltejs/kit';
import * as v from 'valibot';
import { CommandIdSchema } from '#lib/commands/payload-fields.js';
import { requireViewer } from '#lib/server/auth/guards.js';
import { parseCommand } from '#lib/server/commands/parse.js';
import {
	applyChangeSet,
	MAX_CHANGE_SET_ITEMS,
	undoChangeSet
} from '#lib/server/domain/change-sets/change-sets.js';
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
