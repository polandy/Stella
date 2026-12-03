import { describe, expect, spyOn, test } from 'bun:test';
import type { Viewer } from '#lib/server/access/visibility.js';
import type { MentionedIn } from '#lib/server/domain/mentions/mentioned-in.js';
import type { AppServices } from '#lib/server/services/app-services.js';
import { mentionsSection } from './mentions';

const VIEWER = { id: 'user-1', householdId: 'h1' } as Viewer;
const ctx = { viewerId: 'user-1', nameOf: () => null, nameOfAuthor: () => 'Hans Brunner' };

const entry: MentionedIn = {
	kind: 'journal',
	entryId: 'j1',
	sourceContactId: 'c-anna',
	sourceName: 'Anna Brunner',
	authorId: 'user-2',
	visibility: 'shared',
	day: '2026-09-01',
	recordedAt: 7,
	title: null,
	body: 'lunch'
};

function services(journal: Promise<MentionedIn[]>) {
	return {
		notes: {
			mentionedInDeps: {
				mentions: {
					listNoteMentionsOfVisibleTo: () => Promise.resolve([]),
					listJournalMentionsOfVisibleTo: () => journal
				}
			}
		}
	} as unknown as Pick<AppServices, 'notes'>;
}

describe('mentionsSection', () => {
	test('hands back a promise at once, without waiting for the read', async () => {
		let release: (found: MentionedIn[]) => void = () => {};
		const read = new Promise<MentionedIn[]>((resolve) => (release = resolve));
		const section = mentionsSection(services(read), VIEWER, 'c-bea', ctx);

		const pending = Symbol('pending');
		expect(await Promise.race([section.mentionedIn, Promise.resolve(pending)])).toBe(pending);

		release([entry]);
		const result = await section.mentionedIn;
		if (result.status !== 'read') throw new Error('expected a read result');
		const views = result.references;
		expect(views).toHaveLength(1);
		expect(views[0]).toMatchObject({ entryId: 'j1', sourceName: 'Anna Brunner', kind: 'journal' });
	});

	test('no reference is an empty list, not a missing key', async () => {
		const section = mentionsSection(services(Promise.resolve([])), VIEWER, 'c-bea', ctx);
		expect(await section.mentionedIn).toEqual({ status: 'read', references: [] });
	});

	test('a failed read resolves to the failed state and is logged, so the page still loads', async () => {
		const failure = new Error('mentions down');
		const logged = spyOn(console, 'error').mockImplementation(() => {});
		try {
			const section = mentionsSection(services(Promise.reject(failure)), VIEWER, 'c-bea', ctx);
			expect(await section.mentionedIn).toEqual({ status: 'failed' });
			expect(logged).toHaveBeenCalledTimes(1);
			expect(logged.mock.calls[0]).toContain(failure);
		} finally {
			logged.mockRestore();
		}
	});
});
