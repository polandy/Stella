import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import type { CommandHandlers } from '#lib/server/domain/commands/dispatch.js';
import { ContactGoneError } from '#lib/server/domain/contacts/require-visible.js';
import { commandDepsWith } from '#lib/server/domain/testing/index.js';
import { answerOf, formOf, routeEvent } from '#lib/server/testing/index.js';
import { HomeGoneError } from '#lib/server/domain/homes/homes.js';
import { homeActions as actions } from './homes';

const t = createTranslator('en');
const de = createTranslator('de');
const NOT_FOUND = { kind: 'error', status: 404, message: t('errors.contact.notFound') } as const;

/** Posts to Anna's page with only the given commands known. */
const post = (
	action: keyof typeof actions,
	handlers: Partial<CommandHandlers>,
	fields: Record<string, string>,
	locale: 'en' | 'de' = 'en'
) => {
	const services = { offline: { commandDeps: commandDepsWith(handlers) } };
	const event = { services, params: { id: 'anna' }, form: formOf(fields), locale };
	return answerOf(actions[action](routeEvent(event)));
};

describe('changeHomeLine', () => {
	const form = { homeId: 'home-1', label: 'Home', value: ' Seeweg 9 ' };

	it('changes the line for whom the form says, everyone when it does not, and says for how many', async () => {
		const sent: unknown[] = [];
		const handlers: Partial<CommandHandlers> = {
			'home.changeLine': async (_actor, payload) => {
				sent.push(payload);
				return { homeId: payload.homeId, changedFor: 3 };
			}
		};
		const answer = { kind: 'data', data: { homeChangedFor: 3 } };
		expect(await post('changeHomeLine', handlers, { ...form, scope: 'only' })).toMatchObject(
			answer
		);
		await post('changeHomeLine', handlers, { ...form, label: '', contactId: 'someone-else' });
		const line = { contactId: 'anna', homeId: 'home-1', value: 'Seeweg 9' };
		expect(sent).toEqual([
			{ ...line, label: 'Home', scope: 'only' },
			{ ...line, label: null, scope: 'everyone' }
		]);
	});

	it('asks for an address when it is left empty', async () => {
		expect(await post('changeHomeLine', {}, { ...form, value: ' ' }, 'de')).toEqual({
			kind: 'fail',
			status: 400,
			data: { homeError: de('errors.field.needValue') }
		});
	});

	it('answers 404 for a person out of sight and a home gone meanwhile, each with its reason', async () => {
		const failing = (error: Error): Partial<CommandHandlers> => ({
			'home.changeLine': async () => {
				throw error;
			}
		});
		expect(await post('changeHomeLine', failing(new ContactGoneError()), form)).toEqual(NOT_FOUND);
		expect(await post('changeHomeLine', failing(new HomeGoneError()), form)).toEqual({
			kind: 'error',
			status: 404,
			message: t('errors.home.notFound')
		});
	});
});
