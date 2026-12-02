import { STUB_RELEASE_TAG, STUB_RELEASE_URL } from './release-feed';

// A stand-in for GitHub's `releases/latest` (docs/dev/02 §2.17.1), started by `playwright.config.ts` and `e2e/run.sh` and reached via `UPDATE_FEED_URL`; it never changes its answer.

const port = Number(process.env.PORT ?? 4174);

Bun.serve({
	port,
	hostname: '127.0.0.1',
	fetch() {
		return Response.json({ tag_name: STUB_RELEASE_TAG, html_url: STUB_RELEASE_URL });
	}
});

console.log(`▶ release feed stub on http://127.0.0.1:${port}`);
