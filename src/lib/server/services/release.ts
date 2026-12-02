import type { Clock } from '../clock';
import type { Config } from '../config';
import { createUpdateCheck, type UpdateCheck } from '../domain/release/update-check';
import { parseVersion } from '../domain/release/version';
import { createGitHubReleaseFeed } from '../release/github-feed';

// The `release` context (docs/dev/08 §8.3, docs/dev/02 §2.17.1); built once per process because every request shares the check's cached answer.
export interface ReleaseServices {
	/** Null when this instance makes no check: the operator did not ask, or the build has no readable release number. */
	updateCheck: UpdateCheck | null;
}

/** The part of the configuration the release context reads. */
export type ReleaseWiringConfig = Pick<Config, 'updateCheck' | 'updateFeedUrl'>;

export interface ReleaseWiring {
	config: ReleaseWiringConfig;
	clock: Clock;
	/** The version this build is (`APP_VERSION`), what the newest release is compared with. */
	version: string;
}

export function createReleaseServices({ config, clock, version }: ReleaseWiring): ReleaseServices {
	if (!config.updateCheck || !parseVersion(version)) return { updateCheck: null };
	return {
		updateCheck: createUpdateCheck({
			feed: createGitHubReleaseFeed({ version, url: config.updateFeedUrl || undefined }),
			clock,
			currentVersion: version
		})
	};
}
