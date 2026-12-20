import type { Command } from '../../../commands/commands';
import { ARGUMENTS_NOT_FITTING, type ToolCall } from '../../../assistant/tools';
import { writeCommandOf } from '../../../assistant/writes';
import { createTranslator } from '../../../i18n/translate';
import type { Clock } from '../../clock';
import { readCommand } from '../../commands/parse';
import type { IdGenerator } from '../../id';
import type { CommandActor, CommandOutcome } from '../commands/dispatch';

// The handlers behind the shared write tools (docs/dev/02 §2.28.10): each call becomes the command the page sends, applied once as the member, so its checks, access and history are the page's.

/** What a write tool answers when the same command is being applied by another run. */
export const WRITE_BUSY = 'This write is still being applied; ask again.';

export interface AssistantWriteDeps {
	/** `dispatchCommand` over the app's command deps. */
	dispatch(actor: CommandActor, command: Command): Promise<CommandOutcome>;
	ids: IdGenerator;
	clock: Clock;
}

/** What a write tool answers: the record written, or why nothing was. */
export type WriteResult =
	{ written: { tool: string; personId: string; id: string | null } } | { error: string };

export interface AssistantWrites {
	/** Runs one write tool as `actor`; a refusal, a tool it does not know, or arguments that do not fit, is an error result, never a throw. */
	write(
		actor: CommandActor,
		call: Pick<ToolCall, 'name' | 'arguments'>,
		today: string
	): Promise<WriteResult>;
}

/** The id a command's result names first: the record it wrote or changed. */
function idOfResult(result: unknown): string | null {
	if (typeof result !== 'object' || result === null) return null;
	const found = Object.entries(result).find(
		([key, value]) => key.endsWith('Id') && typeof value === 'string'
	);
	return typeof found?.[1] === 'string' ? found[1] : null;
}

export function createAssistantWrites(deps: AssistantWriteDeps): AssistantWrites {
	return {
		async write(actor, call, today) {
			const made = writeCommandOf(call, {
				id: deps.ids.next(),
				issuedAt: deps.clock.now(),
				today
			});
			if (made === undefined) return { error: `No write tool is called ${call.name}.` };
			if ('error' in made) return made;
			const read = readCommand(made.command);
			if (!read.ok) return { error: ARGUMENTS_NOT_FITTING };
			const outcome = await deps.dispatch(actor, read.command);
			switch (outcome.status) {
				case 'applied':
					return {
						written: {
							tool: call.name,
							personId: made.personId,
							id: idOfResult(outcome.result)
						}
					};
				case 'refused':
					return { error: outcome.reason(createTranslator(actor.locale)) };
				case 'busy':
					return { error: WRITE_BUSY };
			}
		}
	};
}
