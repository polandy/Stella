import { describe, expect, it } from 'bun:test';
import type { Command } from '../../../commands/commands';
import { ARGUMENTS_NOT_FITTING } from '../../../assistant/tools';
import { phrase } from '../../../i18n/phrase';
import { createTranslator } from '../../../i18n/translate';
import type { CommandActor, CommandOutcome } from '../commands/dispatch';
import { createAssistantWrites, WRITE_BUSY } from './writes';

const actor: CommandActor = { userId: 'u1', householdId: 'h1', locale: 'de' };
const today = '2026-12-20';

function writesAnswering(outcome: CommandOutcome) {
	const dispatched: { actor: CommandActor; command: Command }[] = [];
	const writes = createAssistantWrites({
		dispatch: async (who, command) => {
			dispatched.push({ actor: who, command });
			return outcome;
		},
		ids: { next: () => '01JAAAAAAAAAAAAAAAAAAAAAAA' },
		clock: { now: () => 1_000 }
	});
	return { writes, dispatched };
}

describe('createAssistantWrites', () => {
	it('applies the call as the member’s command and names the record it wrote', async () => {
		const { writes, dispatched } = writesAnswering({
			status: 'applied',
			result: { noteId: 'n9' },
			repeated: false
		});
		const result = await writes.write(
			actor,
			{ name: 'add_note', arguments: { personId: 'c1', text: ' Allergic to nuts ' } },
			today
		);
		expect(result).toEqual({ written: { tool: 'add_note', personId: 'c1', id: 'n9' } });
		expect(dispatched).toEqual([
			{
				actor,
				command: {
					id: '01JAAAAAAAAAAAAAAAAAAAAAAA',
					issuedAt: 1_000,
					type: 'note.add',
					payload: {
						contactId: 'c1',
						body: 'Allergic to nuts',
						visibility: 'shared',
						isPinned: false
					}
				}
			}
		]);
	});

	it('names a moment by its entry', async () => {
		const { writes } = writesAnswering({
			status: 'applied',
			result: {
				entryId: 'e1',
				anchorContactId: 'c1',
				mentionedContactIds: [],
				createdContactIds: [],
				linkSuggestion: null,
				visibility: 'shared'
			},
			repeated: false
		});
		expect(
			await writes.write(
				actor,
				{ name: 'add_moment', arguments: { personId: 'c1', text: 'Zoo', day: null } },
				today
			)
		).toEqual({ written: { tool: 'add_moment', personId: 'c1', id: 'e1' } });
	});

	it('answers the command’s refusal in the member’s language', async () => {
		const refusal = phrase('errors.command.idTaken');
		const { writes } = writesAnswering({ status: 'refused', reason: refusal });
		expect(
			await writes.write(
				actor,
				{ name: 'tick_todo', arguments: { personId: 'c1', todoId: 't1' } },
				today
			)
		).toEqual({ error: refusal(createTranslator('de')) });
	});

	it('answers a command still being applied', async () => {
		const { writes } = writesAnswering({ status: 'busy' });
		expect(
			await writes.write(
				actor,
				{ name: 'tick_todo', arguments: { personId: 'c1', todoId: 't1' } },
				today
			)
		).toEqual({ error: WRITE_BUSY });
	});

	it('applies nothing for a tool it does not know, a read tool, or arguments that do not fit', async () => {
		const { writes, dispatched } = writesAnswering({ status: 'busy' });
		expect(
			await writes.write(actor, { name: 'person', arguments: { name: 'Lea' } }, today)
		).toEqual({
			error: 'No write tool is called person.'
		});
		expect(
			await writes.write(actor, { name: 'add_note', arguments: { personId: 'c1' } }, today)
		).toEqual({
			error: ARGUMENTS_NOT_FITTING
		});
		await writes.write(
			actor,
			{ name: 'tick_todo', arguments: { personId: 'c1', todoId: 't1' } },
			today
		);
		expect(dispatched.map(({ command }) => command.type)).toEqual(['todo.tick']);
	});
});
