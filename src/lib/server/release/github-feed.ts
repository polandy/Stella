import { readCapped } from '../http/read-capped';
import { readLatestRelease, type LatestRelease, type ReleaseFeed } from '../domain/release/feed';

// GitHub adapter for the `ReleaseFeed` port (docs/dev/04 §4.9), unauthenticated; not given the request's abort signal, since the answer is cached for a day for everyone.

export const STELLA_RELEASE_FEED = 'https://api.github.com/repos/polandy/Stella/releases/latest';

/** Before giving up on this round. */
const TIMEOUT_MS = 5_000;

/** GitHub's is a few kB; anything larger is not one. */
const MAX_BYTES = 64 * 1024;

export interface GitHubReleaseFeedOptions {
	/** So the request identifies itself as GitHub asks callers to. */
	version: string;
	/** Defaults to Stella's own feed. */
	url?: string;
	/** Overridable for tests; defaults to the platform's `fetch`. */
	fetch?: typeof globalThis.fetch;
}

export function createGitHubReleaseFeed({
	version,
	url = STELLA_RELEASE_FEED,
	fetch = globalThis.fetch
}: GitHubReleaseFeedOptions): ReleaseFeed {
	return {
		async latest(): Promise<LatestRelease | null> {
			const response = await fetch(url, {
				headers: {
					accept: 'application/vnd.github+json',
					'user-agent': `Stella/${version}`
				},
				signal: AbortSignal.timeout(TIMEOUT_MS)
			});

			// A repository that has never published one is an answer, not a failure.
			if (response.status === 404) return null;
			if (!response.ok) throw new Error(`release feed answered ${response.status}`);

			return readLatestRelease(
				JSON.parse(new TextDecoder().decode(await readCapped(response, MAX_BYTES)))
			);
		}
	};
}
