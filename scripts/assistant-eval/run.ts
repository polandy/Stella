import { homedir } from 'node:os';
import { join } from 'node:path';
import {
	AssistantAnswerUnreadableError,
	AssistantTimedOutError,
	type LanguageModel
} from '../../src/lib/server/domain/assistant/ports';
import { CASES, TODAY, type Category, type EvalCase } from './cases';
import { HOLDOUT } from './holdout';
import { createEvalModel, withoutEndpoint, type Endpoint } from './model';
import { score, type Score } from './score';
import { VARIANTS, type Variant } from './variants';

// Measures prompt variants against a real model, one request at a time (README.md); nothing here runs in the normal tests.

/** Holds `NAME=value` lines on the machine that runs the evaluation; its content is never printed. */
const ENV_FILE = join(homedir(), '.config/stella/assistant-eval.env');
const envFile = Bun.file(ENV_FILE);
const kept = new Map(
	((await envFile.exists()) ? await envFile.text() : '').split('\n').flatMap((line) => {
		const [, name, value] = /^\s*(?:export\s+)?(\w+)\s*=\s*(.*?)\s*$/.exec(line) ?? [];
		return name && value ? [[name, value.replace(/^(["'])(.*)\1$/, '$2')] as const] : [];
	})
);
/** The environment wins over the file, so one run can point elsewhere. */
const need = (name: string) => {
	const value = process.env[name] || kept.get(name);
	if (!value) throw new Error(`Set ${name}, in the environment or in ${ENV_FILE}.`);
	return value;
};
const option = (name: string) => {
	const at = process.argv.indexOf(`--${name}`);
	return at < 0 ? null : (process.argv[at + 1] ?? null);
};

const endpoint: Endpoint = {
	url: need('EVAL_URL').replace(/\/+$/, ''),
	model: need('EVAL_MODEL')
};
const chosen = (option('variants') ?? 'baseline').split(',');
const runs = Number(option('runs') ?? 1);
if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs is a whole number from 1.');
const only = option('cases')?.split(',') ?? null;
const out = option('out');
const cases = { tuned: CASES, holdout: HOLDOUT, all: [...CASES, ...HOLDOUT] }[
	option('set') ?? 'tuned'
];
if (!cases) throw new Error('--set is tuned, holdout or all.');
const named = (test: EvalCase, name: string) => test.id === name || test.category === name;
// Each name must match: a mistyped one would leave its cases out unseen.
const unknown = only?.filter((name) => !cases.some((test) => named(test, name))) ?? [];
if (unknown.length)
	throw new Error(`--cases: no case or category "${unknown.join('", "')}" in this set.`);
const picked = cases.filter((test) => !only || only.some((name) => named(test, name)));

interface Call {
	ms: number;
	prompt: number;
	cached: number;
	completion: number;
}
interface Row extends Score {
	variant: string;
	run: number;
	id: string;
	category: Category;
	calls: Call[];
	ms: number;
}

let calls: Call[] = [];
/** The server answered 500 because it could not read the tool call the model wrote. */
let brokenToolCall = false;
/** The app's own adapter over a fetch that keeps each call's time and token counts. */
const measured = (async (input: string | URL | Request, init?: RequestInit) => {
	const start = performance.now();
	const response = await fetch(input, init);
	const body = await response.text();
	brokenToolCall ||= response.status === 500 && body.includes('invalid arguments in call to tool');
	const usage = (
		JSON.parse(body) as {
			usage?: {
				prompt_tokens?: number;
				completion_tokens?: number;
				prompt_tokens_details?: { cached_tokens?: number };
			};
		}
	).usage;
	calls.push({
		ms: Math.round(performance.now() - start),
		prompt: usage?.prompt_tokens ?? 0,
		cached: usage?.prompt_tokens_details?.cached_tokens ?? 0,
		completion: usage?.completion_tokens ?? 0
	});
	return new Response(body, {
		status: response.status,
		headers: { 'content-type': 'application/json' }
	});
}) as typeof fetch;

const median = (values: number[]) =>
	[...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const rows: Row[] = [];

const ATTEMPTS = 4;
const PAUSE_MS = 20_000;
const TIMEOUT_MS = 60_000;
/** So many in a row are a dead endpoint, not a slow model. */
const TIMEOUTS_IN_A_ROW = 5;
let timeouts = 0;
const missed = (why: string): Score => ({
	verdict: 'missed',
	plausibleWrong: 0,
	asked: 0,
	intentRight: null,
	problems: [why]
});
/** One case scored; an endpoint that is gone is waited for, then ends the run, since a lost connection says nothing about the prompt; an answer slower than the app allows is missed. */
async function measuredScore(
	variant: Variant,
	model: LanguageModel,
	test: EvalCase
): Promise<Score> {
	for (let attempt = 1; ; attempt++) {
		calls = [];
		brokenToolCall = false;
		try {
			// The case's whole time, as one request has it in the app.
			const signal = AbortSignal.timeout(TIMEOUT_MS);
			const read = await variant.read(model, test.text, test.today ?? TODAY, signal);
			const result = score(test, read);
			timeouts = 0;
			return result;
		} catch (error) {
			if (error instanceof AssistantAnswerUnreadableError) return missed('unreadable answer');
			// The same prompt gets the same broken call, so trying again is pointless.
			if (brokenToolCall) return missed('the model wrote a tool call the server could not read');
			if (error instanceof AssistantTimedOutError && ++timeouts < TIMEOUTS_IN_A_ROW) {
				calls = [{ ms: TIMEOUT_MS, prompt: 0, cached: 0, completion: 0 }];
				return missed('timed out');
			}
			const said = withoutEndpoint(endpoint, String(error));
			if (attempt === ATTEMPTS) {
				// Ended here, not thrown: an uncaught error is printed with its properties, address and all.
				console.error(said);
				process.exit(1);
			}
			console.log(`${test.id}: ${said} Trying again.`);
			await Bun.sleep(PAUSE_MS);
		}
	}
}

for (const name of chosen) {
	const variant = VARIANTS[name];
	if (!variant)
		throw new Error(`No variant ${name}; there are ${Object.keys(VARIANTS).join(', ')}.`);
	const model = createEvalModel(endpoint, {
		reasoningEffort: variant.reasoning ?? 'none',
		fetch: measured
	});
	for (let run = 1; run <= runs; run++)
		for (const test of picked) {
			const result = await measuredScore(variant, model, test);
			rows.push({
				variant: name,
				run,
				id: test.id,
				category: test.category,
				...result,
				calls,
				ms: calls.reduce((sum, c) => sum + c.ms, 0)
			});
			if (result.verdict !== 'right')
				console.log(
					`${name} #${run} ${test.id}: ${result.verdict} · ${result.problems.join(' | ')}`
				);
		}
	const mine = rows.filter((row) => row.variant === name);
	const count = (verdict: string, of = mine) => of.filter((row) => row.verdict === verdict).length;
	const told = mine.filter((row) => row.intentRight !== null);
	console.log(`\n## ${name}: ${variant.describe}`);
	console.log(
		`right ${count('right')} · missed ${count('missed')} · wrong ${count('wrong')} of ${mine.length}; plausible wrong writes ${mine.reduce((n, r) => n + r.plausibleWrong, 0)}; left open ${mine.reduce((n, r) => n + r.asked, 0)}; intent ${told.filter((r) => r.intentRight).length}/${told.length}`
	);
	const flat = mine.flatMap((row) => row.calls);
	console.log(
		`median ${median(mine.map((r) => r.ms))} ms, slowest ${Math.max(...mine.map((r) => r.ms))} ms; prompt ${median(flat.map((c) => c.prompt))} tokens (${median(flat.map((c) => c.cached))} cached), answer ${median(flat.map((c) => c.completion))}; calls per text ${(flat.length / mine.length).toFixed(1)}`
	);
	for (const category of new Set(mine.map((row) => row.category))) {
		const of = mine.filter((row) => row.category === category);
		console.log(
			`  ${category}: ${count('right', of)}/${count('missed', of)}/${count('wrong', of)}`
		);
	}
	console.log('');
	if (out) await Bun.write(out, JSON.stringify(rows, null, '\t'));
}
