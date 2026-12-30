import { describe, expect, it } from 'bun:test';
import {
	afterRun,
	beforeRun,
	FRESH,
	isBlockedAnswer,
	isOwnWork,
	MAX_ATTEMPTS,
	MAX_BLOCKS,
	type Memory,
	type Outcome,
	type Situation
} from './quick-check-hook';

const NOW: Situation = {
	changedCode: true,
	green: false,
	state: 's1',
	answer: 'Done.',
	background: []
};
const red = { code: 1, text: 'quick check RED: types' };
const crash = { code: 2, text: 'quick check NOT FINISHED, this is not green: lint' };
const green = { code: 0, text: 'quick check GREEN: 1 changed file' };
const memory = (over: Partial<Memory>): Memory => ({ ...FRESH, ...over });
const kind = (outcome: Outcome | null) =>
	outcome === null ? 'run' : outcome.block ? 'block' : outcome.message ? 'told' : 'silent';

describe('isBlockedAnswer', () => {
	it.each([
		'BLOCKED: which name?',
		'I did a lot.\n\nBLOCKED: which name?',
		'Done so far.\n\n**BLOCKED:** which name?\n- a\n- b',
		'## BLOCKED: tests ready',
		'> BLOCKED: not my change',
		'BLOCKED: red before my change\n\nThe details follow here.'
	])('lets %j through', (answer) => {
		expect(isBlockedAnswer(answer)).toBe(true);
	});

	it.each([
		'',
		'Done.',
		'It was blocked: by a test.',
		'I would write BLOCKED: here, but I am done.',
		'First\n\nBLOCKED: earlier\n\nSolved that, all done.'
	])('does not take %j for a question', (answer) => {
		expect(isBlockedAnswer(answer)).toBe(false);
	});
});

describe('isOwnWork', () => {
	it.each([
		'commit: feat: x',
		'commit (amend): feat: x',
		'commit (merge): Merge branch',
		'cherry-pick: x',
		'rebase (pick): x',
		'rebase (continue): x',
		'rebase -i (reword): x',
		'revert: Revert "x"',
		'am: x'
	])('counts the reflog entry %j', (entry) => {
		expect(isOwnWork(entry)).toBe(true);
	});

	it.each([
		'checkout: moving from a to b',
		'merge origin/main: Fast-forward',
		'pull: Fast-forward',
		'rebase (start): checkout origin/main',
		'rebase (finish): returning to refs/heads/x',
		'reset: moving to HEAD~1',
		'clone: from x',
		''
	])('does not count %j', (entry) => {
		expect(isOwnWork(entry)).toBe(false);
	});
});

describe('beforeRun', () => {
	it('is silent and runs nothing when the session changed no code, whatever the state', () => {
		const last = { state: 's1', kind: 'red', text: 'x' } as const;

		expect(kind(beforeRun({ ...NOW, changedCode: false }, memory({ last })))).toBe('silent');
	});

	it('is silent on a known green state and forgets the attempts', () => {
		const outcome = beforeRun({ ...NOW, green: true }, memory({ attempts: 3, blocks: 4 }));

		expect(kind(outcome)).toBe('silent');
		expect(outcome?.memory).toEqual(memory({ attempts: 0, blocks: 4 }));
	});

	it('asks for a run when nothing is known', () => {
		expect(beforeRun(NOW, FRESH)).toBeNull();
	});

	it('lets a question through, and says the code is not known green', () => {
		const outcome = beforeRun({ ...NOW, answer: 'BLOCKED: which name?' }, FRESH);

		expect(kind(outcome)).toBe('told');
		expect(outcome?.message).toContain('not known to be green');
	});

	it('repeats a known red without a run, as one more attempt', () => {
		const last = { state: 's1', kind: 'red', text: 'the failures' } as const;
		const outcome = beforeRun(NOW, memory({ attempts: 1, blocks: 1, last }));

		expect(kind(outcome)).toBe('block');
		expect(outcome?.block).toContain('the failures');
		expect(outcome?.memory).toMatchObject({ attempts: 2, blocks: 2 });
		expect(beforeRun({ ...NOW, state: 's2' }, memory({ attempts: 1, last }))).toBeNull();
	});

	it.each(['subagent', 'workflow', 'teammate'])('waits for a running %s', (type) => {
		const outcome = beforeRun({ ...NOW, background: [type] }, FRESH);

		expect(kind(outcome)).toBe('told');
		expect(outcome?.message).toContain('in the background');
	});

	it('blocks once per state while a shell command runs, then lets it wait', () => {
		const waiting = { ...NOW, background: ['shell'] };
		expect(beforeRun(waiting, FRESH)).toBeNull();

		const { memory: after } = afterRun(waiting, FRESH, red);
		expect(kind(beforeRun(waiting, after))).toBe('told');
		expect(beforeRun({ ...waiting, state: 's2' }, after)).toBeNull();
	});
});

describe('afterRun', () => {
	it('is silent on green and starts counting anew', () => {
		const outcome = afterRun(NOW, memory({ attempts: 4, blocks: 6 }), green);

		expect(kind(outcome)).toBe('silent');
		expect(outcome.memory).toEqual(memory({ blocks: 6 }));
	});

	it('does not believe an exit code 0 without the word', () => {
		expect(kind(afterRun(NOW, FRESH, { code: 0, text: '' }))).toBe('block');
	});

	it('blocks on red with the failures and the ways to ask', () => {
		const { block } = afterRun(NOW, FRESH, red);

		expect(block).toContain('quick check RED: types');
		expect(block).toContain(`attempt 1 of ${MAX_ATTEMPTS}`);
		expect(block).toContain('BLOCKED: not my change');
		expect(block).toContain('BLOCKED: tests ready');
	});

	it('hands over at the last attempt, then always lets go', () => {
		let now = memory({});
		const kinds: string[] = [];
		let last: Outcome | undefined;
		for (let i = 1; i <= MAX_ATTEMPTS; i++) {
			last = afterRun({ ...NOW, state: `s${i}` }, now, red);
			kinds.push(kind(last));
			now = last.memory;
		}
		expect(kinds).toEqual(Array(MAX_ATTEMPTS).fill('block'));
		expect(last?.block).toContain('Stop fixing');
		expect(last?.block).toContain(`BLOCKED: quick check red after ${MAX_ATTEMPTS} attempts`);

		const released = beforeRun({ ...NOW, state: 'other' }, now);
		expect(kind(released)).toBe('told');
		expect(released?.message).toContain('RED');
		expect(released?.message).toContain('goes to Claude');
	});

	it('counts on after a wake-up, and after the limit a green run by hand ends it', () => {
		const spent = memory({ attempts: MAX_ATTEMPTS, blocks: MAX_ATTEMPTS });

		expect(beforeRun({ ...NOW, green: true }, spent)?.memory.attempts).toBe(0);
	});

	it('never blocks more often than the cap of a session, green or not in between', () => {
		const outcome = afterRun(NOW, memory({ blocks: MAX_BLOCKS - 1 }), red);
		expect(outcome.block).toContain('Stop fixing');

		expect(kind(beforeRun({ ...NOW, state: 's2' }, outcome.memory))).toBe('told');
	});

	it('blocks once for a crash, as not the code’s fault, and lets the second one go', () => {
		const first = afterRun(NOW, FRESH, crash);
		expect(kind(first)).toBe('block');
		expect(first.block).toContain('the tool failed');
		expect(first.memory.attempts).toBe(0);

		expect(beforeRun(NOW, first.memory)).toBeNull();
		const second = afterRun(NOW, first.memory, crash);
		expect(kind(second)).toBe('told');
		expect(second.message).toContain('NOT CHECKED');

		expect(kind(beforeRun(NOW, second.memory))).toBe('told');
		expect(beforeRun({ ...NOW, state: 's2' }, second.memory)).toBeNull();
	});

	it('takes a killed check for a crash', () => {
		expect(afterRun(NOW, FRESH, { code: null, text: '' }).memory.last?.kind).toBe('crashed');
	});
});
