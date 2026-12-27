// Says whether a push to main may skip e2e and image (docs/dev/08 §8.9); run by ci-reuse.sh, in CI.

import { reuseVerdict } from '../src/lib/ci-reuse';
import { ghRead } from './ci-full';

const [repo = '', sha = ''] = process.argv.slice(2);
const { reuse, reason } = await reuseVerdict(repo, sha, ghRead);
console.log(`ci-reuse: ${reuse ? 'reuse' : 'full run'}: ${reason}`);
process.exit(reuse ? 0 : 1);
