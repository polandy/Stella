import { allNews, newsFor } from '../../../whatsnew/news';
import { compareVersions, readWhatsNew, type Release } from '../../../whatsnew/parse';

// What a member is shown after an update, and when it counts as seen (docs/dev/09 §9.4).

/** The version that runs and the text of its `whatsnew.md`. */
export interface RunningBuild {
	readonly version: string;
	readonly whatsNew: string;
}

/** Persistence port for the version whose news a member last saw. */
export interface WhatsNewSeenStore {
	/** Null while nothing is stored. */
	read(userId: string): Promise<string | null>;
	store(userId: string, version: string): Promise<void>;
}

export interface WhatsNewDeps {
	seen: WhatsNewSeenStore;
	build: () => RunningBuild;
}

const releasesOf = (build: RunningBuild) => readWhatsNew(build.whatsNew)?.releases ?? [];

/** The releases this member has yet to be shown, newest first; with none, the running version is stored at once. */
export async function unseenNews(deps: WhatsNewDeps, userId: string): Promise<readonly Release[]> {
	const build = deps.build();
	const stored = await deps.seen.read(userId);
	const { show, seen } = newsFor(releasesOf(build), build.version, stored);
	if (show.length === 0 && seen !== stored) await deps.seen.store(userId, seen);
	return show;
}

/** The member closed the notice whose newest release was `drawn`; an update meanwhile keeps its own news, and the stored version never goes back. */
export async function closeNews(deps: WhatsNewDeps, userId: string, drawn: string): Promise<void> {
	const { version } = deps.build();
	const upTo = compareVersions(drawn, version) < 0 ? drawn : version;
	const stored = await deps.seen.read(userId);
	if (stored === null || compareVersions(upTo, stored) > 0) await deps.seen.store(userId, upTo);
}

/** The full list and the running version; opening it counts as having seen it. */
export async function openAllNews(
	deps: WhatsNewDeps,
	userId: string
): Promise<{ running: string; releases: readonly Release[] }> {
	const build = deps.build();
	await closeNews(deps, userId, build.version);
	return { running: build.version, releases: allNews(releasesOf(build), build.version) };
}
