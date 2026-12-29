import { describe, expect, it } from 'bun:test';
import { type HeldPage, navigationTurns, repeatedSteps, stepsHome } from './navigation-turns';

// Only the latest navigation may be reissued, or the reader is pulled back to where they no longer are.

describe('navigationTurns', () => {
	it('lets the latest navigation go ahead once its removals are sent', () => {
		const turns = navigationTurns();
		const toPeople = turns.take();
		expect(toPeople()).toBe(true);
	});

	it('stops a held navigation once a newer one has started', () => {
		const turns = navigationTurns();
		const toPeople = turns.take();
		const toPerson = turns.take();
		expect(toPeople()).toBe(false);
		expect(toPerson()).toBe(true);
	});

	it('keeps separate layouts from answering for each other', () => {
		const one = navigationTurns();
		const other = navigationTurns();
		const held = one.take();
		other.take();
		expect(held()).toBe(true);
	});
});

describe('repeatedSteps', () => {
	it('counts a step nothing repeated as the reader’s own', () => {
		expect(repeatedSteps().wasRepeat()).toBe(false);
	});

	it('names the repeated step once, so the next one counts again', () => {
		const steps = repeatedSteps();
		let gone = 0;
		steps.repeat(() => gone++);
		expect(gone).toBe(1);
		expect(steps.wasRepeat()).toBe(true);
		expect(steps.wasRepeat()).toBe(false);
	});
});

describe('stepsHome', () => {
	const PERSON = 'https://stella.test/contacts/lena';
	const PEOPLE = 'https://stella.test/contacts';

	/** The page as it stands when a step is held: its own address, and a shallow one over it. */
	const at = (url: string, shallow?: string): HeldPage => ({
		url: new URL(url),
		shallow: shallow ? { url: new URL(shallow) } : null
	});

	/** Whether `settled` has resolved once everything already due has run. */
	async function hasSettled(settled: Promise<void>): Promise<boolean> {
		let done = false;
		void settled.then(() => (done = true));
		await Promise.resolve();
		await Promise.resolve();
		return done;
	}

	it('has nothing to wait for before a step', async () => {
		const home = stepsHome();
		expect(await hasSettled(home.settled())).toBe(true);
		expect(home.landed(PERSON)).toBe(false);
	});

	it('waits until the router is back on the page that was held', async () => {
		const home = stepsHome();
		home.started(at(PERSON));
		const settled = home.settled();
		expect(await hasSettled(settled)).toBe(false);
		expect(home.landed(PERSON)).toBe(true);
		expect(await hasSettled(settled)).toBe(true);
	});

	// A native hash link leaves the shallow address of an earlier jump standing beside the page's new one.
	it('knows the page by either of its addresses, the one a shallow step left behind or its own', async () => {
		for (const address of [`${PERSON}#content`, `${PERSON}#section-notes`]) {
			const home = stepsHome();
			home.started(at(`${PERSON}#content`, `${PERSON}#section-notes`));
			expect(home.landed(PEOPLE)).toBe(false);
			expect(home.landed(address)).toBe(true);
			expect(await hasSettled(home.settled())).toBe(true);
		}
	});

	it('takes a step to another page for the reader’s own and waits on', async () => {
		const home = stepsHome();
		home.started(at(PERSON));
		expect(home.landed(PEOPLE)).toBe(false);
		expect(await hasSettled(home.settled())).toBe(false);
	});

	it('lets every waiter go when a second Back is held before the first has landed', async () => {
		const home = stepsHome();
		home.started(at(PERSON));
		const first = home.settled();
		home.started(at(PERSON));
		const second = home.settled();
		expect(home.landed(PERSON)).toBe(true);
		expect(await hasSettled(first)).toBe(true);
		expect(await hasSettled(second)).toBe(true);
	});

	it('names the router’s step once, so the next one counts as the reader’s', () => {
		const home = stepsHome();
		home.started(at(PERSON));
		expect(home.landed(PERSON)).toBe(true);
		expect(home.landed(PERSON)).toBe(false);
	});
});
