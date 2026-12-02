// The reading of an answer nobody here wrote is pure, so the untrusted-payload rules are tested without a network (docs/dev/02 §2.17.1, docs/dev/04 §4.9).

export interface LatestRelease {
	/** The release tag exactly as published, e.g. `v0.0.11`. */
	tag: string;
	/** Where a person can read about it, or null when the feed named no usable page. */
	url: string | null;
}

/** Where the latest release is asked for. Implemented at the edge; faked in tests. */
export interface ReleaseFeed {
	/** The newest release, or null when the feed has none. Throws when it cannot be reached. */
	latest(): Promise<LatestRelease | null>;
}

/** A link only if it is an `https:` page: it travels into an `href`, where a `javascript:` URL would run, so the line renders without a link instead. */
export function webUrlOrNull(raw: unknown): string | null {
	if (typeof raw !== 'string' || raw === '') return null;
	try {
		// `new URL` refuses an https URL without a host outright, so the scheme is the whole test.
		return new URL(raw).protocol === 'https:' ? raw : null;
	} catch {
		return null;
	}
}

/** The release in a GitHub `releases/latest` body, or null when the body is not one. */
export function readLatestRelease(payload: unknown): LatestRelease | null {
	if (typeof payload !== 'object' || payload === null) return null;
	const { tag_name: tag, html_url: url } = payload as Record<string, unknown>;
	if (typeof tag !== 'string' || tag === '') return null;
	return { tag, url: webUrlOrNull(url) };
}
