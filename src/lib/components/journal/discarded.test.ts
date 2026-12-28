import { describe, expect, it } from 'bun:test';
import { EMPTY_DRAFT } from '#lib/story/journal-draft.js';
import { unsavedDrafts } from '#lib/story/unsaved-drafts.js';
import {
	discardedDrafts,
	forgetSent,
	keepRefused,
	openJournal,
	sentBehind,
	type JournalWay,
	type PutAway
} from './discarded';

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

const today = '2050-06-15';

function device() {
	const held = new Map<string, string>();
	return unsavedDrafts(
		{
			getItem: (key) => held.get(key) ?? null,
			setItem: (key, value) => void held.set(key, value),
			removeItem: (key) => void held.delete(key),
			keys: () => [...held.keys()]
		},
		'mira'
	);
}

describe('forgetSent', () => {
	const sent = { ...EMPTY_DRAFT, body: 'Sent' };
	const newer = { ...EMPTY_DRAFT, body: 'Written since' };
	const kept = (draft: typeof sent) => {
		const drafts = device();
		drafts.keep('c1', draft, { today, hadPhotos: false });
		return drafts;
	};

	it('forgets the draft of a form still on screen', () => {
		const drafts = kept(sent);
		forgetSent(drafts, 'c1', { draft: sent, today, isLeft: false });
		expect(drafts.read('c1', today)).toBeNull();
	});

	it('forgets what a form left behind had sent, and tells the form opened since', () => {
		const drafts = kept(sent);
		const told: string[] = [];
		const leave = sentBehind.place('c1', ({ body }) => told.push(body) > 0);
		forgetSent(drafts, 'c1', { draft: sent, today, isLeft: true });
		leave();
		expect(drafts.read('c1', today)).toBeNull();
		expect(told).toEqual(['Sent']);
	});

	it('leaves what was written since on the device', () => {
		const drafts = kept(newer);
		forgetSent(drafts, 'c1', { draft: sent, today, isLeft: true });
		expect(drafts.read('c1', today)?.draft.body).toBe('Written since');
	});
});

describe('keepRefused', () => {
	const refused = { draft: { ...EMPTY_DRAFT, body: 'Refused' }, hadPhotos: false, today };

	it('keeps the text on the device when no form of that journal is on screen', async () => {
		const drafts = device();
		await keepRefused(drafts, 'c1', refused);
		expect(drafts.read('c1', today)).toEqual({ draft: refused.draft, hadPhotos: false });
		expect(drafts.read('c2', today)).toBeNull();
	});

	it('stands above what was started and left since, whose lost photos are still said', async () => {
		const drafts = device();
		drafts.keep('c1', { ...EMPTY_DRAFT, body: 'Newer' }, { today, hadPhotos: true });
		await keepRefused(drafts, 'c1', refused);
		expect(drafts.read('c1', today)).toEqual({
			draft: { ...EMPTY_DRAFT, body: 'Refused\n\nNewer' },
			hadPhotos: true
		});
	});

	it('goes to the form on screen, which keeps it itself', async () => {
		const drafts = device();
		const taken: PutAway[] = [];
		const leave = discardedDrafts.place('c1', (left) => taken.push(left) > 0);
		await keepRefused(drafts, 'c1', { ...refused, hadPhotos: true });
		leave();
		expect(taken).toEqual([
			{ draft: refused.draft, isBack: true, hadPhotos: true, isHidden: false }
		]);
		expect(drafts.read('c1', today)).toBeNull();
	});
});
