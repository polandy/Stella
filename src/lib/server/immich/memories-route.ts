import { isWholeDay } from '../../dates/calendar';
import type { Viewer } from '../access/visibility';
import {
	immichMemoriesOn,
	immichMemoryPage,
	type ImmichMemoryDeps
} from '../domain/memories/immich';
import { IMMICH_MEDIA_CACHE_CONTROL, type RouteRefusal } from './routes';

// Decided here so it is tested without a server; `src/routes/(app)/immich/on-this-day/+server.ts` only wires it (docs/dev/02 §2.12.1).

/** `?day=`, and for *Show more* `&year=&from=`, both or neither. */
export interface ImmichMemoriesQuery {
	day: string | null;
	year: string | null;
	from: string | null;
}

const NOT_SIGNED_IN: RouteRefusal = { status: 401, message: 'errors.notSignedIn' };
const NOT_FOUND: RouteRefusal = { status: 404, message: 'errors.notFound' };

const COUNT = /^\d{1,6}$/;

/** `GET /immich/on-this-day?day=` for any member, signed for their household: earlier years' photos of the day, or with `&year=&from=` the next of that year; an Immich failure is said in the body. */
export async function answerImmichMemories(
	deps: ImmichMemoryDeps | null,
	viewer: Viewer | null,
	query: ImmichMemoriesQuery
): Promise<Response | RouteRefusal> {
	if (!viewer) return NOT_SIGNED_IN;
	if (!deps) return NOT_FOUND;
	const { day, year, from } = query;
	if (day === null || !isWholeDay(day)) return NOT_FOUND;
	if ((year === null) !== (from === null)) return NOT_FOUND;
	if (year !== null && from !== null && !(COUNT.test(year) && COUNT.test(from))) return NOT_FOUND;
	const view =
		year !== null && from !== null
			? await immichMemoryPage(deps, viewer, day, Number(year), Number(from))
			: await immichMemoriesOn(deps, viewer, day);
	return Response.json(view, { headers: { 'Cache-Control': IMMICH_MEDIA_CACHE_CONTROL } });
}
