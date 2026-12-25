import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import type { CommandHandlers } from '#lib/server/domain/commands/dispatch.js';
import { ContactGoneError } from '#lib/server/domain/contacts/require-visible.js';
import { commandDepsWith } from '#lib/server/domain/testing/index.js';
import { answerOf, formOf, routeEvent } from '#lib/server/testing/index.js';
import { ContactFieldGoneError } from '#lib/server/domain/contact-fields/contact-fields.js';
import { fieldActions as actions } from './fields';

const t = createTranslator('en');
const de = createTranslator('de');
const BACK = { kind: 'redirect', status: 303, location: '/contacts/anna' } as const;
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

describe('editField', () => {
	it('rewrites the field on the person the URL names, an emptied label taken off', async () => {
		const sent: unknown[] = [];
		const handlers: Partial<CommandHandlers> = {
			'field.edit': async (_actor, payload) => {
				sent.push(payload);
				return { fieldId: payload.fieldId };
			}
		};
		const form = { contactId: 'someone-else', fieldId: 'f1', value: ' Seeweg 9 ' };
		expect(await post('editField', handlers, { ...form, label: 'Home' })).toEqual(BACK);
		expect(await post('editField', handlers, { ...form, label: '' })).toEqual(BACK);
		const written = { contactId: 'anna', fieldId: 'f1', value: 'Seeweg 9' };
		expect(sent).toEqual([
			{ ...written, label: 'Home' },
			{ ...written, label: null }
		]);
	});

	it('asks for a value when it is left empty, in the reader’s words', async () => {
		for (const value of ['', '  '])
			expect(await post('editField', {}, { fieldId: 'f1', value }, 'de')).toEqual({
				kind: 'fail',
				status: 400,
				data: { fieldError: de('errors.field.needValue') }
			});
	});

	it('answers 404 for a person out of sight and a field gone meanwhile, each with its reason', async () => {
		const failing = (error: Error): Partial<CommandHandlers> => ({
			'field.edit': async () => {
				throw error;
			}
		});
		const form = { fieldId: 'f1', value: 'x' };
		expect(await post('editField', failing(new ContactGoneError()), form)).toEqual(NOT_FOUND);
		expect(await post('editField', failing(new ContactFieldGoneError()), form)).toEqual({
			kind: 'error',
			status: 404,
			message: t('errors.field.gone')
		});
	});
});

describe('removeField', () => {
	it('takes the field off the person the URL names', async () => {
		const sent: unknown[] = [];
		const handlers: Partial<CommandHandlers> = {
			'field.remove': async (_actor, payload) => {
				sent.push(payload);
				return { fieldId: payload.fieldId };
			}
		};
		expect(await post('removeField', handlers, { fieldId: 'f1' })).toEqual(BACK);
		expect(sent).toEqual([{ contactId: 'anna', fieldId: 'f1' }]);
	});

	it('refuses a form that names no field, and a person the viewer cannot see', async () => {
		expect(await post('removeField', {}, {})).toEqual({ kind: 'fail', status: 400, data: {} });
		const gone: Partial<CommandHandlers> = {
			'field.remove': async () => {
				throw new ContactGoneError();
			}
		};
		expect(await post('removeField', gone, { fieldId: 'f1' })).toEqual(NOT_FOUND);
	});
});
