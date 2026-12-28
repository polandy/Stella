import { describe, expect, it } from 'bun:test';
import { composerAtOpen } from './composer-state';
import { draftWaiting, giveBack, takeDrafts } from './given-back';

const draft = composerAtOpen({
	candidates: [],
	kept: null,
	held: null,
	draft: null,
	anchorId: null,
	commandId: 'cmd-1'
});

describe('a draft given back', () => {
	it('goes to Home while it is on screen, without leading there', async () => {
		const taken: unknown[] = [];
		const stop = takeDrafts(async (given) => void taken.push(given));
		let opened = 0;
		await giveBack('u1', draft, async () => void opened++);
		stop();
		expect(taken).toEqual([draft]);
		expect(opened).toBe(0);
		expect(draftWaiting('u1')).toBeNull();
	});

	it('waits for Home when that is not on screen, and is taken once', async () => {
		let opened = 0;
		await giveBack('u1', draft, async () => void opened++);
		expect(opened).toBe(1);
		expect(draftWaiting('u1')).toBe(draft);
		expect(draftWaiting('u1')).toBeNull();
	});

	it('joins one already waiting, above it, so neither is lost', async () => {
		await giveBack('u1', { ...draft, body: 'First' }, async () => {});
		await giveBack('u1', { ...draft, body: 'Second' }, async () => {});
		expect(draftWaiting('u1')?.body).toBe('Second\n\nFirst');
	});

	it('takes nothing over from what waits for another member', async () => {
		await giveBack('u1', { ...draft, body: 'Theirs' }, async () => {});
		await giveBack('u2', { ...draft, body: 'Mine' }, async () => {});
		expect(draftWaiting('u2')?.body).toBe('Mine');
	});

	it('is never handed to another member', async () => {
		await giveBack('u1', draft, async () => {});
		expect(draftWaiting('u2')).toBeNull();
		expect(draftWaiting('u1')).toBeNull();
	});

	it('goes to the Home on screen now, not to one that left after it came', async () => {
		const taken: string[] = [];
		const stopFirst = takeDrafts(async () => void taken.push('first'));
		const stopSecond = takeDrafts(async () => void taken.push('second'));
		stopFirst();
		await giveBack('u1', draft, async () => {});
		stopSecond();
		expect(taken).toEqual(['second']);
	});
});
