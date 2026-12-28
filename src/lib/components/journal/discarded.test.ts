import { describe, expect, it } from 'bun:test';
import { EMPTY_DRAFT } from '#lib/story/journal-draft.js';
import { discardedDrafts, openJournal, type JournalWay } from './discarded';

function wayThat(answers: string) {
	const steps: string[] = [];
	const way: JournalWay = {
		flush: async () => void steps.push('flush'),
		preloadData: async (href) => {
			steps.push(`read ${href}`);
			return { type: answers };
		},
		goto: async (href) => void steps.push(`goto ${href}`)
	};
	return { way, steps };
}

describe('openJournal', () => {
	it('sends the pending removals, reads the journal, and only then goes there', async () => {
		const { way, steps } = wayThat('loaded');
		await openJournal(way, 'c1');
		expect(steps).toEqual(['flush', 'read /contacts/c1/journal', 'goto /contacts/c1/journal']);
	});

	it('stays on the page when the journal cannot be read', async () => {
		const { way, steps } = wayThat('error');
		await expect(openJournal(way, 'c1')).rejects.toThrow('journal not readable: error');
		expect(steps).toEqual(['flush', 'read /contacts/c1/journal']);
	});

	it('leaves a cancelled draft with nobody when the journal stays shut', async () => {
		const { way } = wayThat('redirect');
		const cancelled = {
			draft: { ...EMPTY_DRAFT },
			isBack: false,
			hadPhotos: false,
			isHidden: false
		};
		const given = discardedDrafts.give('c1', cancelled, () => openJournal(way, 'c1'));
		await expect(given).rejects.toThrow('journal not readable: redirect');
	});
});
