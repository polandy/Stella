import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import type { CommandHandlers } from '#lib/server/domain/commands/dispatch.js';
import { ContactGoneError } from '#lib/server/domain/contacts/require-visible.js';
import { commandDepsWith } from '#lib/server/domain/testing/index.js';
import { answerOf, formOf, routeEvent } from '#lib/server/testing/index.js';
import { tagActions as actions } from './tags';

// Taking a tag off on the profile card (docs/dev/02 §2.8): the same command the assistant sends.

const t = createTranslator('en');

/** Posts `form` on Anna's page; `sent` holds the payloads of the tag commands. */
async function remove(form: FormData, handler?: CommandHandlers['tag.remove']) {
	const sent: unknown[] = [];
	const commandDeps = commandDepsWith({
		'tag.remove': async (actor, payload) => {
			sent.push(payload);
			return handler ? handler(actor, payload) : { tagId: payload.tagId };
		}
	});
	const services = { offline: { commandDeps } };
	const answer = await answerOf(
		actions.removeTag(routeEvent({ services, params: { id: 'anna' }, form }))
	);
	return { answer, sent };
}

describe('removeTag', () => {
	it('takes the tag off the page’s person, whatever the form says, and shows them again', async () => {
		const { answer, sent } = await remove(formOf({ tagId: 't1', contactId: 'someone-else' }));
		expect(answer).toEqual({ kind: 'redirect', status: 303, location: '/contacts/anna' });
		expect(sent).toEqual([{ contactId: 'anna', tagId: 't1' }]);
	});

	it('refuses a post naming no tag, and removes nothing', async () => {
		const { answer, sent } = await remove(formOf({}));
		expect(answer).toEqual({ kind: 'fail', status: 400, data: {} });
		expect(sent).toEqual([]);
	});

	it('answers 404 for a person the viewer cannot see', async () => {
		const { answer } = await remove(formOf({ tagId: 't1' }), async () => {
			throw new ContactGoneError();
		});
		expect(answer).toEqual({ kind: 'error', status: 404, message: t('errors.contact.notFound') });
	});
});
