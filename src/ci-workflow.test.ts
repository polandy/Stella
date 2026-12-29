import { describe, expect, it } from 'bun:test';
import { join } from 'node:path';

// The wiring of ci.yml that scripts/ci-full.ts relies on (docs/dev/08 §8.9).
const repoRoot = join(import.meta.dir, '..');

interface Job {
	name?: string;
	permissions?: Record<string, string>;
	if?: string;
	needs?: string | string[];
	strategy?: { matrix?: { shard?: number[] } };
	'timeout-minutes'?: number;
	steps?: Array<{
		id?: string;
		if?: string;
		run?: string;
		uses?: string;
		with?: Record<string, unknown>;
		env?: Record<string, string>;
	}>;
}
interface Workflow {
	on: { push: { branches: string[] } };
	concurrency: { group: string; 'cancel-in-progress': string };
	jobs: Record<string, Job>;
}

async function workflow(): Promise<Workflow> {
	const text = await Bun.file(join(repoRoot, '.github/workflows/ci.yml')).text();
	return Bun.YAML.parse(text) as Workflow;
}

const QUICK = ['plan', 'verify', 'pr-check'];
const SUMMARY = 'full-set';
const needsOf = (job: Job) => (typeof job.needs === 'string' ? [job.needs] : (job.needs ?? []));
function jobOf(jobs: Record<string, Job>, id: string): Job {
	const found = jobs[id];
	if (found === undefined) throw new Error(`ci.yml has no job ${id}`);
	return found;
}
const envOf = (job: Job) => Object.assign({}, ...(job.steps ?? []).map((step) => step.env ?? {}));

describe('ci.yml', () => {
	it('has exactly the quick jobs, the costly jobs and the summary', async () => {
		const { jobs } = await workflow();
		expect(Object.keys(jobs).toSorted()).toEqual([...QUICK, 'image', 'e2e', SUMMARY].toSorted());
	});

	it('runs the summary always and makes it need every costly job', async () => {
		const { jobs } = await workflow();
		const summary = jobOf(jobs, SUMMARY);
		expect(summary.if).toBe('always()');
		const costly = Object.keys(jobs).filter((id) => !QUICK.includes(id) && id !== SUMMARY);
		expect(costly.length).toBeGreaterThan(0);
		expect(needsOf(summary).toSorted()).toEqual(['plan', 'verify', ...costly].toSorted());
	});

	it('names the summary full set unless the plan deferred the costly jobs', async () => {
		const { jobs } = await workflow();
		expect(jobOf(jobs, SUMMARY).name).toBe(
			"${{ needs.plan.outputs.mode == 'deferred' && 'full set (deferred to the merge turn)' || needs.plan.result == 'cancelled' && 'full set (cancelled before the plan)' || 'full set' }}"
		);
	});

	it('gives each required quick job its name only where it runs, so a skip never carries it', async () => {
		const { jobs } = await workflow();
		for (const id of ['verify', 'pr-check']) {
			const job = jobOf(jobs, id);
			expect(job.if).toBeDefined();
			expect(job.name).toBe(`\${{ ${job.if} && '${id}' || '${id} (not run here)' }}`);
		}
	});

	it('runs the reuse verdict and saves the browser cache only on main', async () => {
		const { jobs } = await workflow();
		const step = (job: string, find: (s: { id?: string; run?: string }) => boolean) =>
			(jobOf(jobs, job).steps ?? []).find(find);
		expect(step('plan', (s) => s.id === 'reuse')?.if).toBe(
			"github.event_name == 'push' && github.ref == 'refs/heads/main'"
		);
		expect(step('verify', (s) => s.id === 'browsers')?.if).toBe("github.ref == 'refs/heads/main'");
		expect(step('verify', (s) => s.run === 'bunx playwright install chromium')?.if).toBe(
			"github.ref == 'refs/heads/main' && steps.browsers.outputs.cache-hit != 'true'"
		);
	});

	it('holds a pull request to the unit coverage of its changed lines', async () => {
		const steps = jobOf((await workflow()).jobs, 'verify').steps ?? [];
		const run = steps.map((step) => step.run);
		const check = steps.find((step) => step.run?.startsWith('bun run coverage:changed'));
		expect(run.indexOf('bun run test:coverage')).toBeGreaterThan(-1);
		expect(run.indexOf(check?.run)).toBeGreaterThan(run.indexOf('bun run test:coverage'));
		expect(check?.if).toBe("github.event_name == 'pull_request'");
		expect(check?.run).toBe('bun run coverage:changed "origin/$BASE_REF"');
		expect(check?.env).toEqual({ BASE_REF: '${{ github.base_ref }}' });
	});

	it('fetches the history in verify for a pull request only, which alone reads it', async () => {
		const { jobs } = await workflow();
		const checkout = jobOf(jobs, 'verify').steps?.find((step) =>
			step.uses?.startsWith('actions/checkout@')
		);
		expect(checkout?.with?.['fetch-depth']).toBe(
			"${{ github.event_name == 'pull_request' && '0' || '1' }}"
		);
	});

	it('gates each costly job on the plan alone', async () => {
		const { jobs } = await workflow();
		for (const id of ['image', 'e2e']) {
			expect(needsOf(jobOf(jobs, id))).toEqual(['plan']);
			expect(jobOf(jobs, id).if).toBe(
				"${{ !cancelled() && needs.plan.outputs.costly != 'false' }}"
			);
		}
	});

	it('keeps the eight e2e shards', async () => {
		const { jobs } = await workflow();
		expect(jobOf(jobs, 'e2e').strategy?.matrix?.shard).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
	});

	it('ends a hung e2e shard inside Playwright, with time left to upload its trace', async () => {
		const e2e = jobOf((await workflow()).jobs, 'e2e');
		const steps = e2e.steps ?? [];
		const suite = steps.findIndex((step) => step.run?.startsWith('bunx playwright test '));
		const limit = Number(/ --global-timeout=(\d+)$/.exec(steps[suite]?.run ?? '')?.[1]);
		const jobLimit = (e2e['timeout-minutes'] ?? 0) * 60_000;
		expect(limit).toBeGreaterThan(0);
		// Set-up and post steps together took up to 66 s in 328 green shard jobs.
		expect(jobLimit - limit).toBeGreaterThanOrEqual(120_000);
		const upload = steps.findIndex((step) => step.uses?.startsWith('actions/upload-artifact@'));
		expect(upload).toBeGreaterThan(suite);
		expect(steps[upload]?.if).toBe('failure()');
		// Playwright keeps the trace of an unfinished test in the hidden `.playwright-artifacts-*`.
		expect(steps[upload]?.with).toMatchObject({
			path: 'test-results',
			'include-hidden-files': true
		});
	});

	it('names the hanging test on CI', async () => {
		const config = await Bun.file(join(repoRoot, 'playwright.config.ts')).text();
		expect(config).toContain(
			"process.env.CI ? [['list'], ['github'], ['./e2e/running-test-reporter.ts']]"
		);
	});

	it('runs the quick jobs everywhere but on fanin/full', async () => {
		const { jobs } = await workflow();
		expect(jobOf(jobs, 'verify').if).toBe("github.ref != 'refs/heads/fanin/full'");
		expect(jobOf(jobs, 'plan').if).toBeUndefined();
		expect(jobOf(jobs, 'pr-check').if).toBe("github.event_name == 'pull_request'");
	});

	it('runs on pushes to main and the two merge-turn refs, one run per ref on the latter', async () => {
		const { on, concurrency } = await workflow();
		expect(on.push.branches).toEqual(['main', 'fanin/full', 'fanin/train']);
		expect(concurrency.group).toBe('ci-${{ github.ref }}');
		expect(concurrency['cancel-in-progress']).toBe(
			"${{ github.event_name == 'pull_request' || startsWith(github.ref, 'refs/heads/fanin/') }}"
		);
	});

	it('hands the plan and the summary the same context, the switch and the needs', async () => {
		const { jobs } = await workflow();
		const context = {
			EVENT: '${{ github.event_name }}',
			REF: '${{ github.ref }}',
			REPOSITORY: '${{ github.repository }}',
			HEAD_REF: '${{ github.head_ref }}',
			HEAD_REPOSITORY: '${{ github.event.pull_request.head.repo.full_name }}',
			PR_AUTHOR: '${{ github.event.pull_request.user.login }}',
			RUN_ATTEMPT: '${{ github.run_attempt }}',
			FULL_AT_TURN: '${{ vars.FULL_AT_TURN }}'
		};
		expect(envOf(jobOf(jobs, 'plan'))).toMatchObject({
			...context,
			REUSE: '${{ steps.reuse.outputs.reuse }}'
		});
		expect(envOf(jobOf(jobs, SUMMARY))).toMatchObject({
			...context,
			NEEDS: '${{ toJSON(needs) }}',
			RUN_ID: '${{ github.run_id }}',
			SHA: '${{ github.sha }}',
			GH_TOKEN: '${{ github.token }}'
		});
	});

	it('lets the summary read the pull request run of its commit and nothing more', async () => {
		const { jobs } = await workflow();
		expect(jobOf(jobs, SUMMARY).permissions).toEqual({ contents: 'read', actions: 'read' });
	});
});
