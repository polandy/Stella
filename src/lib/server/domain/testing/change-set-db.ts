import type { CommandPayloads, CommandType } from '../../../commands/commands';
import type { Logger } from '../../log/logger';
import * as schema from '../../db/schema';
import type { createServices } from '../../services/app-services';
import { testConfig } from '../../testing/test-config';
import { testDb } from '../../testing/test-db';
import { fixedClock } from './clock';
import { sequentialIds } from './ids';

const NOW = Date.UTC(2026, 11, 23, 9);

/** The real services over an in-memory database: the members `u1` and `u2`, and Lea, whom both see. The test hands in `createServices`, which support files may not import. */
export function changeSetDb(create: typeof createServices, log?: Logger) {
	const { db, sqlite } = testDb();
	const clock = fixedClock(NOW);
	const adapters = { db, sqlite, clock, ids: sequentialIds() };
	const services = create({
		config: testConfig(),
		...adapters,
		version: '1.0.0',
		...(log && { log })
	});
	db.insert(schema.household).values({ id: 'h1', name: 'H' }).run();
	const users = ['u1', 'u2'].map((id) => ({
		id,
		householdId: 'h1',
		email: `${id}@x.test`,
		name: id
	}));
	db.insert(schema.user).values(users).run();
	const lea = { id: 'lea', householdId: 'h1', createdBy: 'u1', displayName: 'Lea' };
	db.insert(schema.contact).values(lea).run();
	const { commandDeps } = services.offline;
	return { db, clock, services, deps: services.changeSets.changeSetDeps, commandDeps };
}

/** A command of `type`, as the preview would send it. */
export function commandWith<T extends CommandType>(type: T, payload: CommandPayloads[T]) {
	return { id: `cmd-${type}`, type, payload, issuedAt: NOW };
}

const onLea = { contactId: 'lea', visibility: 'shared' as const };
const bare = { note: null, url: null };
const yearly = { recursYearly: true, remind: true };

/** One of each command a change set takes, with what a test wants different. */
export const changeSetCommands = {
	note: (body = 'Plays the cello') => commandWith('note.add', { ...onLea, body, isPinned: false }),
	/** An idea, or a gift given on `givenOn`. */
	gift: (title = 'Fondue set', givenOn: string | null = null) => {
		const state = givenOn === null ? 'idea' : 'given';
		return commandWith('gift.add', { ...onLea, ...bare, state, title, givenOn, occasion: null });
	},
	todo: (title = 'Send the recipe') => commandWith('todo.add', { ...onLea, title, dueOn: null }),
	date: (date = '--06-12', label = 'Name day') =>
		commandWith('date.add', { contactId: 'lea', kind: 'custom', label, date, ...yearly }),
	/** A birthday as an older device or proposal sends it, as a date (ADR-152). */
	birthday: (date: string) =>
		commandWith('date.add', { contactId: 'lea', kind: 'birthday', label: null, date, ...yearly }),
	/** Sets (a day), mutes or unmutes (`muted` alone), or removes (`null`) the birthday. */
	setBirthday: (date?: string | null, muted?: boolean) =>
		commandWith('contact.setBirthday', {
			contactId: 'lea',
			...(date !== undefined && { date }),
			...(muted !== undefined && { muted })
		}),
	plan: (title = 'Go to the zoo') => commandWith('plan.add', { ...onLea, ...bare, title }),
	birthYear: (year = '2019') => commandWith('contact.birthEstimate', { contactId: 'lea', year }),
	school: (value = '2. Klasse (2026/27)') =>
		commandWith('field.add', { contactId: 'lea', kind: 'school', label: null, value })
};
