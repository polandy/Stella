import { describe, expect, it } from 'bun:test';
import type { Contact } from '#lib/server/domain/contacts/contacts.js';
import type { OccasionEntry } from '#lib/server/domain/gifts/occasion-list.js';
import { answerOf, formOf, routeEvent } from '#lib/server/testing/index.js';
import type { RequestEvent } from '@sveltejs/kit';
import { occasionListActions } from './occasion-list';

// Putting somebody on the Christmas list by hand, taking them off, and the undo of both (docs/dev/02 §2.25.18).

const actions = occasionListActions('/back');

function world(visible: boolean) {
	const stored = new Map<string, boolean>();
	const services = {
		gifts: {
			occasionListDeps: {
				occasionList: {
					entries: async (): Promise<OccasionEntry[]> => [],
					set: async (_h: string, _o: string, contactId: string, onList: boolean) => {
						stored.set(contactId, onList);
					},
					clear: async (_h: string, _o: string, contactId: string) => {
						stored.delete(contactId);
					}
				},
				contacts: {
					findByIdVisibleTo: async () => (visible ? ({ id: 'c1' } as Contact) : null)
				},
				clock: { now: () => 5 }
			}
		}
	} as never;
	return { services, stored };
}

const post = (
	services: never,
	run: 'putOnList' | 'takeOffList' | 'clearListEntry',
	fields: Record<string, string>
) => answerOf(actions[run](routeEvent<RequestEvent>({ services, form: formOf(fields) })));

describe('occasionListActions', () => {
	it('putOnList stores the person and redirects back', async () => {
		const w = world(true);
		expect(await post(w.services, 'putOnList', { contactId: 'c1' })).toEqual({
			kind: 'redirect',
			status: 303,
			location: '/back'
		});
		expect([...w.stored]).toEqual([['c1', true]]);
	});

	it('takeOffList stores off', async () => {
		const w = world(true);
		await post(w.services, 'takeOffList', { contactId: 'c1' });
		expect([...w.stored]).toEqual([['c1', false]]);
	});

	it('clearListEntry removes the entry', async () => {
		const w = world(true);
		await post(w.services, 'putOnList', { contactId: 'c1' });
		await post(w.services, 'clearListEntry', { contactId: 'c1' });
		expect(w.stored.size).toBe(0);
	});

	it('a missing person id answers 400', async () => {
		const w = world(true);
		expect(await post(w.services, 'putOnList', {})).toMatchObject({ kind: 'fail', status: 400 });
		expect(w.stored.size).toBe(0);
	});

	it('a person the member may not see answers the refusal, nothing is stored', async () => {
		const w = world(false);
		expect(await post(w.services, 'putOnList', { contactId: 'c1' })).toMatchObject({
			kind: 'error',
			status: 404
		});
		expect(w.stored.size).toBe(0);
	});
});
