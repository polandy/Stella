import type { Clock } from '../../clock';
import type { LatestRelease, ReleaseFeed } from './feed';
import { isNewerRelease } from './version';

// Asks the feed at most once a day and remembers the answer across requests; the asking is a port, so nothing here touches the network (docs/dev/02 §2.17.1).

/** How long an answer is kept before the feed is asked again. */
export const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** After a failure: shorter than the interval, so a moment's trouble does not say "unreachable" all day, longer than a page load, so an outage is not a request per visitor. */
export const RETRY_INTERVAL_MS = 60 * 60 * 1000;

/** What Settings can say; an instance that makes no check has no status, said by the edge rather than a fourth state. */
export type UpdateState = 'current' | 'available' | 'unreachable';

interface StatusBase {
	/** The version this instance is running. */
	current: string;
	/** Where to read about the newest release, or null when the feed named no usable page. */
	releaseUrl: string | null;
	/** When the feed last answered, as epoch milliseconds; null when it never has. */
	checkedAt: number | null;
	/** The most recent attempt failed, so what is shown is older than it looks. */
	stale: boolean;
}

/** `available` carries the release it found, so the line has nothing to fall back on; the other two may have nothing to name. */
export type UpdateStatus =
	| (StatusBase & { state: 'available'; latest: string; checkedAt: number })
	| (StatusBase & { state: 'current' | 'unreachable'; latest: string | null });

export interface UpdateCheckDeps {
	feed: ReleaseFeed;
	clock: Clock;
	/** The version this build is, as `X.Y.Z`. */
	currentVersion: string;
}

/** Asks for the newest release, remembers it, and says what it means for this instance. */
export interface UpdateCheck {
	status(): Promise<UpdateStatus>;
}

export function createUpdateCheck({ feed, clock, currentVersion }: UpdateCheckDeps): UpdateCheck {
	let known: LatestRelease | null = null;
	let checkedAt: number | null = null;
	// When the feed was last asked, answered or not, so a failure does not re-ask on every page load.
	let askedAt: number | null = null;
	let stale = false;
	// Shared by two pages opening at once rather than asking twice.
	let asking: Promise<void> | null = null;

	async function ask(): Promise<void> {
		askedAt = clock.now();
		try {
			const latest = await feed.latest();
			checkedAt = clock.now();
			stale = false;
			// A feed with no release at all is an answer, not a failure: nothing to offer.
			if (latest) known = latest;
		} catch {
			// Keep what is known, marked as older; the state below decides whether it is still worth saying.
			stale = true;
		}
	}

	return {
		async status(): Promise<UpdateStatus> {
			const wait = stale ? RETRY_INTERVAL_MS : CHECK_INTERVAL_MS;
			const due = askedAt === null || clock.now() - askedAt >= wait;
			// Cleared where it was set, so a failed request frees the next one; a stale resolved promise would wedge the check for good.
			if (due && !asking) asking = ask().finally(() => (asking = null));
			if (asking) await asking;

			// A known newer release outranks a check that has since failed: the notice is still true.
			if (known !== null && checkedAt !== null && isNewerRelease(currentVersion, known.tag)) {
				return {
					state: 'available',
					current: currentVersion,
					latest: known.tag,
					releaseUrl: known.url,
					checkedAt,
					stale
				};
			}

			return {
				state: checkedAt !== null ? 'current' : 'unreachable',
				current: currentVersion,
				latest: known?.tag ?? null,
				releaseUrl: known?.url ?? null,
				checkedAt,
				stale
			};
		}
	};
}
