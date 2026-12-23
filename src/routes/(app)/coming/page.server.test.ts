import { describe, expect, it } from 'bun:test';
import { commandDepsWith } from '#lib/server/domain/testing/index.js';
import { answerOf, formOf, routeEvent } from '#lib/server/testing/index.js';
import { actions } from './+page.server';

// The answers on `/coming` come back to it (docs/dev/design/screens/coming-up.md).

describe('tickTodo on Coming up', () => {
	it('ticks the to-do and returns to /coming', async () => {
		const services = {
			offline: {
				commandDeps: commandDepsWith({ 'todo.tick': async () => ({ todoId: 't-1' }) })
			}
		};
		const answer = await answerOf(
			actions.tickTodo(
				routeEvent({ services, params: {}, form: formOf({ todoId: 't-1', contactId: 'c-1' }) })
			)
		);
		expect(answer).toEqual({ kind: 'redirect', status: 303, location: '/coming' });
	});
});
