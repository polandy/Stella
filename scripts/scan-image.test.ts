// scripts/scan-image.sh against a fake `docker` that records its calls and answers from env.
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCRIPT = join(import.meta.dir, 'scan-image.sh');
const GHCR = 'ghcr.io/aquasecurity/trivy:0.76.2@sha256:8f6bb947';
const HUB = 'aquasec/trivy:0.76.2@sha256:8f6bb947';

const FAKE = `#!/usr/bin/env bash
echo "$*" >> "$CALLS"
if [[ $1 == pull ]]; then
	[[ $* == *"\${PULL_FAIL:-none}"* ]] && exit 1
	exit 0
fi
sev=
ec=0
while [[ $# -gt 0 ]]; do
	[[ $1 == --severity ]] && sev=$2
	[[ $1 == --exit-code ]] && ec=$2
	shift
done
if [[ $sev == HIGH ]]; then r=\${HIGH_EXIT:-0}; else r=\${CRITICAL_EXIT:-0}; fi
# "findings" answers the way trivy does: with the --exit-code it was given
[[ $r == findings ]] && exit "$ec"
exit "$r"
`;

let dir = '';
beforeAll(() => {
	dir = mkdtempSync(join(tmpdir(), 'scan-image-'));
	writeFileSync(join(dir, 'docker'), FAKE);
	chmodSync(join(dir, 'docker'), 0o755);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let n = 0;
const run = (env: Record<string, string>) => {
	const calls = join(dir, `calls-${n++}`);
	writeFileSync(calls, '');
	const r = Bun.spawnSync(['bash', SCRIPT, 'stella:test'], {
		env: {
			PATH: `${dir}:${process.env.PATH}`,
			HOME: dir,
			XDG_CACHE_HOME: join(dir, 'cache'),
			CALLS: calls,
			...env
		}
	});
	return {
		code: r.exitCode,
		out: r.stdout.toString() + r.stderr.toString(),
		calls: readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean)
	};
};
const runs = (calls: string[]) => calls.filter((c) => c.startsWith('run '));

describe('scripts/scan-image.sh', () => {
	it('uses Docker Hub when the first registry is down, and runs that image', () => {
		const r = run({ PULL_FAIL: 'ghcr.io' });
		expect(r.code).toBe(0);
		expect(r.calls.filter((c) => c.startsWith('pull')).length).toBe(2);
		expect(r.calls[1]).toContain(HUB);
		expect(runs(r.calls)).toHaveLength(2);
		for (const c of runs(r.calls)) expect(c).toContain(HUB);
	});

	it('takes GitHub first when it answers', () => {
		const r = run({});
		expect(r.code).toBe(0);
		expect(runs(r.calls)).toHaveLength(2);
		expect(r.calls.filter((c) => c.startsWith('pull'))).toHaveLength(1);
		expect(r.calls[0]).toContain(GHCR);
		for (const c of runs(r.calls)) expect(c).toContain(GHCR);
	});

	it('fails with a fetch message and no vulnerability text when both are down', () => {
		const r = run({ PULL_FAIL: 'trivy' });
		expect(r.code).not.toBe(0);
		expect(r.out).toContain('could not be fetched');
		expect(r.out).not.toContain('vulnerability;');
		expect(runs(r.calls)).toHaveLength(0);
	});

	it('warns and passes on HIGH findings', () => {
		const r = run({ HIGH_EXIT: 'findings' });
		expect(r.code).toBe(0);
		expect(r.out).toContain('carries a fixable HIGH vulnerability');
		expect(runs(r.calls)).toHaveLength(2);
		for (const c of runs(r.calls)) expect(c).toContain('--exit-code 10');
	});

	it('fails on CRITICAL findings', () => {
		const r = run({ CRITICAL_EXIT: 'findings' });
		expect(r.code).toBe(10);
		expect(r.out).not.toContain('carries a fixable');
		expect(runs(r.calls)).toHaveLength(2);
		for (const c of runs(r.calls)) expect(c).toContain('--exit-code 10');
	});

	for (const code of ['1', '125', '127']) {
		it(`fails without the warning when the HIGH scan aborts with ${code}`, () => {
			const r = run({ HIGH_EXIT: code });
			expect(r.code).toBe(Number(code));
			expect(r.out).not.toContain('carries a fixable');
			expect(runs(r.calls)).toHaveLength(1);
		});
	}
});
