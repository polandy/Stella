import { describe, expect, it } from 'bun:test';
import type { WhatsNewDeps } from '#lib/server/domain/household/whats-new.js';
import { answerOf, formOf, MEMBER, routeEvent } from '#lib/server/testing/index.js';
import { closeNewsAction, homeIsBusy, newsForHome } from './home-news';
import { load } from './settings/whats-new/+page.server';

// The edges of what an update brought (docs/dev/09 §9.4): Home's notice, *Got it*, and the full list.

const TEXT = `# What's new
languages: en, de
since: 0.1.8

## 0.1.10
### en
- **Hello.** Said once. \`Settings > About\`
### de
- **Hallo.** Einmal gesagt. \`Einstellungen > Über Stella\`
`;

function visit(seen: string | null, init: { locale?: 'en' | 'de'; form?: FormData } = {}) {
	const stored: string[] = [];
	const whatsNewDeps: WhatsNewDeps = {
		seen: {
			read: async () => seen,
			store: async (userId, version) => void stored.push(`${userId} ${version}`)
		},
		build: () => ({ version: '0.1.10', whatsNew: TEXT })
	};
	const event = routeEvent<Parameters<typeof load>[0]>({
		services: { whatsNew: { whatsNewDeps } },
		...init
	});
	return { event, stored };
}

const GERMAN = {
	version: '0.1.10',
	points: [{ title: 'Hallo.', sentence: 'Einmal gesagt.', place: 'Einstellungen > Über Stella' }]
};

describe('homeIsBusy', () => {
	const quiet = { welcome: null, compose: false };
	const step = { id: 'add', href: '/contacts/new', done: false } as const;

	it.each([
		['plain Home', quiet, '', false],
		['a narrowed stream', quiet, 'kind=note', false],
		['an empty question', quiet, 'ask=%20', false],
		['the first-run card', { ...quiet, welcome: [step] }, '', true],
		['the composer asked for', { ...quiet, compose: true }, '', true],
		['a question in the address', quiet, 'ask=Who%3F', true]
	])('%s', (_name, home, query, busy) => {
		expect(homeIsBusy(home, new URLSearchParams(query))).toBe(busy);
	});
});

describe('newsForHome', () => {
	it("shows the update in the reader's language and stores nothing", async () => {
		const { event, stored } = visit('0.1.9', { locale: 'de' });
		expect(await newsForHome(event.locals, MEMBER.id, false)).toEqual([GERMAN]);
		expect(stored).toEqual([]);
	});

	it('waits, unseen, while Home is busy', async () => {
		const { event, stored } = visit('0.1.9');
		expect(await newsForHome(event.locals, MEMBER.id, true)).toEqual([]);
		expect(stored).toEqual([]);
	});

	it('stores the running version on first use even while Home is busy', async () => {
		const { event, stored } = visit(null);
		expect(await newsForHome(event.locals, MEMBER.id, true)).toEqual([]);
		expect(stored).toEqual([`${MEMBER.id} 0.1.10`]);
	});
});

describe('closeNews', () => {
	it('stores the version the notice showed, for the member who closed it', async () => {
		const { event, stored } = visit('0.1.9', { form: formOf({ version: '0.1.10' }) });
		expect(await answerOf(closeNewsAction(event))).toEqual({
			kind: 'data',
			data: { newsClosed: true }
		});
		expect(stored).toEqual([`${MEMBER.id} 0.1.10`]);
	});

	it('refuses a post without a readable version', async () => {
		for (const form of [formOf({}), formOf({ version: 'latest' })]) {
			const { event, stored } = visit('0.1.9', { form });
			expect(await answerOf(closeNewsAction(event))).toMatchObject({ kind: 'error', status: 400 });
			expect(stored).toEqual([]);
		}
	});
});

describe('the full list', () => {
	it("names the running version, lists the news in the reader's language and counts as seen", async () => {
		const { event, stored } = visit('0.1.9', { locale: 'de' });
		expect(await answerOf(load(event))).toEqual({
			kind: 'data',
			data: { running: '0.1.10', news: [GERMAN] }
		});
		expect(stored).toEqual([`${MEMBER.id} 0.1.10`]);
	});
});
