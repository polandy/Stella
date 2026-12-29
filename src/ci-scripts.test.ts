import { describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

// The entry of the plan and full set jobs, run as ci.yml runs it.
const repoRoot = join(import.meta.dir, '..');
const PR_ENV = {
	EVENT: 'pull_request',
	REF: 'refs/pull/7/merge',
	REPOSITORY: 'acme/app',
	HEAD_REF: 'feat/x',
	HEAD_REPOSITORY: 'acme/app',
	RUN_ATTEMPT: '1',
	FULL_AT_TURN: ''
};

function run(command: string, env: Record<string, string>) {
	const proc = Bun.spawnSync([process.execPath, join(repoRoot, 'scripts/ci-full.ts'), command], {
		cwd: repoRoot,
		env: { PATH: process.env.PATH ?? '', ...env }
	});
	return { code: proc.exitCode, out: proc.stdout.toString(), err: proc.stderr.toString() };
}

const needs = (image: string, e2e: string) =>
	JSON.stringify({
		plan: { result: 'success', outputs: { mode: 'every-push', costly: 'true' } },
		verify: { result: 'success', outputs: {} },
		image: { result: image, outputs: {} },
		e2e: { result: e2e, outputs: {} }
	});

describe('scripts/ci-full.ts verdict', () => {
	it('exits 0 when every costly job succeeded', () => {
		const result = run('verdict', { ...PR_ENV, NEEDS: needs('success', 'success') });
		expect(result).toMatchObject({
			code: 0,
			out: 'full set: every costly job succeeded on this commit\n'
		});
	});

	it('exits 1 with an error annotation when the costly jobs were skipped', () => {
		const result = run('verdict', { ...PR_ENV, NEEDS: needs('skipped', 'skipped') });
		expect(result).toMatchObject({
			code: 1,
			out: '::error title=full set::the costly jobs must succeed on this commit: image is skipped, e2e is skipped\n'
		});
	});

	it('exits 1 on fanin/full when the pull request run of the commit cannot be read', () => {
		const fullNeeds = JSON.stringify({
			plan: { result: 'success', outputs: { mode: 'turn-full', costly: 'true' } },
			verify: { result: 'skipped', outputs: {} },
			image: { result: 'success', outputs: {} },
			e2e: { result: 'success', outputs: {} }
		});
		const env = { ...PR_ENV, EVENT: 'push', REF: 'refs/heads/fanin/full', SHA: 'a'.repeat(40) };
		// No gh on PATH: the read fails, and an unreadable proof is red.
		const result = run('verdict', { ...env, PATH: '', NEEDS: fullNeeds });
		expect(result.code).toBe(1);
		expect(result.out).toStartWith(
			'::error title=full set::the quick jobs are unproven for this commit: '
		);
	});

	it('exits 1 when the needs are not JSON', () => {
		const result = run('verdict', { ...PR_ENV, NEEDS: '{' });
		expect(result).toMatchObject({
			code: 1,
			out: '::error title=full set::the costly jobs must succeed on this commit (the plan job is missing, so this is a full run): image is missing, e2e is missing\n'
		});
	});
});

describe('scripts/ci-full.ts plan', () => {
	const plan = (env: Record<string, string>) => {
		const output = join(mkdtempSync(join(tmpdir(), 'ci-full-')), 'output');
		try {
			const result = run('plan', { ...env, GITHUB_OUTPUT: output });
			return { ...result, written: readFileSync(output, 'utf8') };
		} finally {
			rmSync(dirname(output), { recursive: true, force: true });
		}
	};

	it('writes the mode and the costly flag', () => {
		expect(plan(PR_ENV).written).toBe('mode=every-push\ncostly=true\n');
		expect(plan({ ...PR_ENV, FULL_AT_TURN: 'true' }).written).toBe('mode=deferred\ncostly=false\n');
	});

	it('skips the costly jobs of main only on the reuse verdict', () => {
		const main = {
			...PR_ENV,
			EVENT: 'push',
			REF: 'refs/heads/main',
			HEAD_REF: '',
			HEAD_REPOSITORY: ''
		};
		expect(plan({ ...main, REUSE: 'true' }).written).toBe('mode=main\ncostly=false\n');
		expect(plan({ ...main, REUSE: 'false' }).written).toBe('mode=main\ncostly=true\n');
	});

	it('refuses an unknown command', () => {
		const result = run('both', PR_ENV);
		expect(result.code).toBe(1);
		expect(result.err).toContain('usage: ci-full.ts plan|verdict, not both');
	});

	it('fails without GITHUB_OUTPUT', () => {
		const result = run('plan', PR_ENV);
		expect(result.code).toBe(1);
		expect(result.err).toContain('GITHUB_OUTPUT is not set');
	});
});
