// What a person is shown after an update (docs/dev/09 §9.4).
import { compareVersions, type Point, type Release } from './parse';

export const SHOWN_VERSIONS = 3;
export const SHOWN_POINTS = 3;

export interface News {
	/** Newest first; empty when there is nothing to show. */
	readonly show: readonly Release[];
	/** The version to store as seen. */
	readonly seen: string;
}

export function newsFor(releases: readonly Release[], running: string, seen: string | null): News {
	if (seen === null) return { show: [], seen: running };
	if (compareVersions(seen, running) >= 0) return { show: [], seen };
	const show = releases
		.filter(
			({ version, points }) =>
				compareVersions(version, seen) > 0 &&
				compareVersions(version, running) <= 0 &&
				Object.keys(points).length > 0
		)
		.toSorted((a, b) => compareVersions(b.version, a.version))
		.slice(0, SHOWN_VERSIONS)
		.map(({ version, points }) => ({
			version,
			points: Object.fromEntries(
				Object.entries(points).map(([language, list]) => [language, list.slice(0, SHOWN_POINTS)])
			)
		}));
	return { show, seen: running };
}

/** One release as a page draws it, in the reader's language. */
export interface ReleaseNews {
	readonly version: string;
	readonly points: readonly Point[];
}

/** The releases with points in that language, as a page draws them. */
export function newsIn(releases: readonly Release[], language: string): ReleaseNews[] {
	return releases.flatMap(({ version, points }) => {
		const list = points[language];
		return list ? [{ version, points: list }] : [];
	});
}

/** The full list: every release up to the running one that has points, newest first. */
export function allNews(releases: readonly Release[], running: string): Release[] {
	return releases
		.filter(
			({ version, points }) =>
				compareVersions(version, running) <= 0 && Object.keys(points).length > 0
		)
		.toSorted((a, b) => compareVersions(b.version, a.version));
}
