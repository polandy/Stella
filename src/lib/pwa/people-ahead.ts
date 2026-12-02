import { keptAt } from './cache-policy';

// Which person pages the worker keeps ahead and which it prunes when no longer visible (docs/dev/04 ADR-114); `src/service-worker/people-ahead.ts` runs it.

/** Where the worker asks who the member can see now. Answered for the session, never kept. */
export const VISIBLE_PEOPLE_PATH = '/api/offline/people';

/** One person the member can see, as the list says. */
export interface VisiblePerson {
	id: string;
	avatarPhotoId: string | null;
}

/** How long a refresh holds, so reading a few pages in a row does not revalidate everyone each time. */
export const REFRESH_INTERVAL_MS = 5 * 60 * 1000;

/** SvelteKit's mask for the page alone, without the root and app layouts. */
const PAGE_ONLY = 'x-sveltekit-invalidated=001';

/** The pages worth reading offline (§7 decision 1); the brief is read on the way over, where reception drops. */
const personPages = (id: string) => [
	`/contacts/${id}`,
	`/contacts/${id}/journal`,
	`/contacts/${id}/brief`
];

/** What to fetch and keep for `people`: their pages as page data, and their avatars. */
export function peopleToKeep(people: readonly VisiblePerson[]): {
	pages: string[];
	avatars: string[];
} {
	return {
		pages: people.flatMap(({ id }) =>
			personPages(id).map((page) => `${page}/__data.json?${PAGE_ONLY}`)
		),
		avatars: people.flatMap(({ avatarPhotoId }) =>
			avatarPhotoId ? [`/media/${avatarPhotoId}?thumb`] : []
		)
	};
}

/** Static routes under `/contacts/`; a route missed here is only pruned, never shown to someone who may not see it. */
const NOT_A_PERSON = new Set(['new', 'quick-add', 'suggest', '__data.json']);

/** Kept keys to delete for anyone not in `visibleIds` (deleted, merged, made private, archived); photos stay as kept. */
export function keysToPrune(
	keptKeys: readonly string[],
	origin: string,
	visibleIds: ReadonlySet<string>
): string[] {
	return keptKeys.filter((key) => {
		const url = new URL(key);
		if (url.origin !== origin) return false;
		const [first, id] = url.pathname.split('/').filter(Boolean);
		if (first !== 'contacts' || id === undefined || NOT_A_PERSON.has(id)) return false;
		return !visibleIds.has(id);
	});
}

/** Whether an answer may replace the held copy: not when older, as a refresh and an open can race; unknown dates never hold it back. */
export function isNewerCopy(answerDate: string | null, keptDate: string | null): boolean {
	const answer = keptAt(answerDate);
	const kept = keptAt(keptDate);
	return answer === null || kept === null || answer >= kept;
}

/** Whether a refresh is due, given when the last one finished (null: never). */
export function refreshDue(lastRunAt: number | null, now: number): boolean {
	return lastRunAt === null || now - lastRunAt >= REFRESH_INTERVAL_MS;
}

/** The list as sent, or null; a broken answer must never read as "nobody visible", which would prune the device empty. */
export function parseVisiblePeople(body: unknown): VisiblePerson[] | null {
	if (typeof body !== 'object' || body === null) return null;
	const people = (body as { people?: unknown }).people;
	if (!Array.isArray(people)) return null;
	const valid = people.every(
		(person: unknown) =>
			typeof person === 'object' &&
			person !== null &&
			typeof (person as VisiblePerson).id === 'string' &&
			((person as VisiblePerson).avatarPhotoId === null ||
				typeof (person as VisiblePerson).avatarPhotoId === 'string')
	);
	return valid
		? people.map(({ id, avatarPhotoId }: VisiblePerson) => ({ id, avatarPhotoId }))
		: null;
}
