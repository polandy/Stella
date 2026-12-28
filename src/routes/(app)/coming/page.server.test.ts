import { describe, expect, it } from 'bun:test';
import { createServices } from '#lib/server/services/app-services.js';
import { commandDepsWith } from '#lib/server/domain/testing/index.js';
import { answerOf, formOf, MEMBER, routeEvent } from '#lib/server/testing/index.js';
import { demoServicesWiring } from '#lib/server/testing/demo-services.js';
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

describe('muteDate on Coming up', () => {
	it('mutes the birthday and returns to /coming', async () => {
		const wiring = demoServicesWiring();
		const services = createServices(wiring);
		const { userId, householdId, contactId } = wiring.sqlite
			.query<{ userId: string; householdId: string; contactId: string }, []>(
				`select u.id as userId, u.household_id as householdId, c.id as contactId
				 from user u join contact c on c.household_id = u.household_id
				 where c.birth_date is not null and c.birth_date_precision <> 'year'
				   and c.visibility = 'shared' limit 1`
			)
			.get()!;
		const answer = await answerOf(
			actions.muteDate(
				routeEvent({
					services,
					user: { ...MEMBER, id: userId, householdId },
					params: {},
					form: formOf({ contactId, dateId: '' })
				})
			)
		);
		expect(answer).toEqual({ kind: 'redirect', status: 303, location: '/coming' });
		// The switch is on the person; no date row stands in for the birthday (ADR-152).
		expect(
			wiring.sqlite.query('select birthday_muted from contact where id = ?').get(contactId)
		).toEqual({ birthday_muted: 1 });
		expect(
			wiring.sqlite
				.query(
					'select count(*) as n from important_date where contact_id = ? and kind not in (?, ?)'
				)
				.get(contactId, 'anniversary', 'custom')
		).toEqual({ n: 0 });
	});
});
