// When the Stop hook runs the quick check and what it answers (docs/dev/08 §8.4.4); .claude/hooks/quick-check.ts does it.

export const MAX_ATTEMPTS = 5;
/** Per session, so that a red that comes back again and again also ends. */
export const MAX_BLOCKS = 15;

export interface Memory {
	/** Red answers since the last green. */
	readonly attempts: number;
	/** Every time this session was kept from stopping. */
	readonly blocks: number;
	readonly last: {
		readonly state: string;
		readonly kind: 'red' | 'crashed';
		readonly text: string;
		/** The agent was let go after this crash. */
		readonly released?: boolean;
	} | null;
}

export const FRESH: Memory = { attempts: 0, blocks: 0, last: null };

export interface Situation {
	readonly changedCode: boolean;
	readonly green: boolean;
	readonly state: string;
	/** The agent's last message. */
	readonly answer: string;
	/** The types of the background tasks that still run. */
	readonly background: readonly string[];
}

export interface Outcome {
	readonly memory: Memory;
	/** Keeps the agent going, with this reason. */
	readonly block?: string;
	/** Lets it stop and tells the user. */
	readonly message?: string;
}

const MARK = /^[\s*#>`_]*BLOCKED:/;

/** A question or a hand-over: `BLOCKED:` opens the answer or a line of its last paragraph. */
export function isBlockedAnswer(answer: string): boolean {
	const text = answer.trim();
	const end = text.split(/\n\s*\n/).at(-1) ?? '';
	return MARK.test(text) || end.split('\n').some((line) => MARK.test(line));
}

/** Reflog entries that write; a checkout, a pull, a clean merge or the start of a rebase brings the work of others. */
export const isOwnWork = (entry: string) =>
	/^(?:commit|cherry-pick|revert|am)\b|^rebase\b[^(:]*\((?!start|finish|abort)/.test(entry);

const WAKES_UP = new Set(['subagent', 'workflow', 'teammate']);

/** The answer that needs no run, or null when the check has to run. */
export function beforeRun(now: Situation, memory: Memory): Outcome | null {
	const { last } = memory;
	if (!now.changedCode) return { memory };
	if (now.green) return { memory: { ...memory, attempts: 0, last: null } };
	const told = (message: string) => ({ memory, message: `Quick check: ${message}` });
	if (memory.attempts >= MAX_ATTEMPTS || memory.blocks >= MAX_BLOCKS) {
		return told('RED or not checked, attempts used up; the work goes to Claude.');
	}
	if (isBlockedAnswer(now.answer)) return told('not run; the code is not known to be green.');
	const known = last?.state === now.state ? last : null;
	const waits = now.background.some((type) => WAKES_UP.has(type));
	if (waits || (known && now.background.includes('shell'))) {
		return told('not run, work goes on in the background; the code is not known to be green.');
	}
	if (known?.released) return told(`NOT CHECKED, the work goes to Claude. ${known.text}`);
	return known?.kind === 'red' ? red(now, memory, known.text) : null;
}

const WAYS_OUT =
	'If it is not your change, end with `BLOCKED: not my change`. If you need an answer, end with a line `BLOCKED: <question>`; if you were only to write the tests, with `BLOCKED: tests ready`.';

function red(now: Situation, memory: Memory, text: string): Outcome {
	const attempts = memory.attempts + 1;
	const blocks = memory.blocks + 1;
	const after = { attempts, blocks, last: { state: now.state, kind: 'red', text } } as const;
	if (attempts >= MAX_ATTEMPTS || blocks >= MAX_BLOCKS) {
		const handOver = `BLOCKED: quick check red after ${attempts} attempts, the work goes to Claude`;
		return {
			memory: after,
			block: `Stop fixing. End now with the line \`${handOver}\` and the failures below.\n\n${text}`
		};
	}
	return {
		memory: after,
		block: `You are not done: the quick check is not green (attempt ${attempts} of ${MAX_ATTEMPTS}). Fix this, then finish.\n\n${text}\n\n${WAYS_OUT}`
	};
}

export interface Checked {
	/** null when a signal ended the check. */
	readonly code: number | null;
	readonly text: string;
}

export function afterRun(now: Situation, memory: Memory, { code, text }: Checked): Outcome {
	if (code === 0 && /^quick check(?: GREEN)?: /m.test(text)) {
		return { memory: { ...memory, attempts: 0, last: null } };
	}
	if (code === 1 && /^quick check RED/m.test(text)) return red(now, memory, text);
	const said = text || 'The check ended without a word.';
	const last = { state: now.state, kind: 'crashed', text: said } as const;
	if (memory.last?.kind === 'crashed') {
		return {
			memory: { ...memory, last: { ...last, released: true } },
			message: `Quick check: NOT CHECKED, the work goes to Claude. ${said}`
		};
	}
	return {
		memory: { ...memory, blocks: memory.blocks + 1, last },
		block: `The quick check could not finish: the tool failed, which need not be your code. Try once to get it running, then finish.\n\n${said}\n\n${WAYS_OUT}`
	};
}
