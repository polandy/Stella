// Says whether a push to main may skip e2e and image (docs/dev/08 §8.9); run by ci-reuse.sh, in CI.

import { reuseVerdict } from '../src/lib/ci-reuse';

async function read(path: string): Promise<unknown> {
	const proc = Bun.spawn(['gh', 'api', path], { stdout: 'pipe', stderr: 'pipe' });
	const [out, err, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited
	]);
	if (code !== 0) throw new Error(`gh api ${path} failed: ${err}`);
	return JSON.parse(out);
}

const [repo = '', sha = ''] = process.argv.slice(2);
const { reuse, reason } = await reuseVerdict(repo, sha, read);
console.log(`ci-reuse: ${reuse ? 'reuse' : 'full run'}: ${reason}`);
process.exit(reuse ? 0 : 1);
