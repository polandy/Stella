import { describe, expect, it } from 'bun:test';
import type { AccountRepository } from '#lib/server/auth/accounts.js';
import { answerOf, formOf, MEMBER, routeEvent } from '#lib/server/testing/index.js';
import { actions } from './+page.server';

// *Blur my private entries* (docs/dev/02 §2.10.1): the switch posts `on` or nothing, and the layout re-running in the same request sees the new choice.

function setBlur(form: FormData) {
	const writes: { userId: string; on: boolean }[] = [];
	const accounts = {
		updateBlurPrivate: async (userId: string, on: boolean) => void writes.push({ userId, on })
	} as unknown as AccountRepository;
	const event = routeEvent<Parameters<typeof actions.setBlur>[0]>({
		services: { auth: { accountDeps: { accounts } as never } },
		url: '/settings',
		form
	});
	return { run: answerOf(actions.setBlur(event)), event, writes };
}

describe('Settings · setBlur', () => {
	it('turns the blur off when the switch posts nothing, for the member who asked', async () => {
		const { run, event, writes } = setBlur(formOf({}));
		expect(await run).toEqual({ kind: 'data', data: { blurSaved: false } });
		expect(writes).toEqual([{ userId: MEMBER.id, on: false }]);
		expect(event.locals.user?.blurPrivate).toBe(false);
	});

	it('turns it back on when the switch posts on', async () => {
		const { run, event, writes } = setBlur(formOf({ blur: 'on' }));
		expect(await run).toEqual({ kind: 'data', data: { blurSaved: true } });
		expect(writes).toEqual([{ userId: MEMBER.id, on: true }]);
		expect(event.locals.user?.blurPrivate).toBe(true);
	});
});
