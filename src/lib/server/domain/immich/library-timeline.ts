import type { LibraryMonths, LibraryView } from '../../../immich/library';
import { lastDayOf } from '../../../immich/library-nav';
import type { Viewer } from '../../access/visibility';
import { cameraDayOf, cameraDaysWindow } from './camera-day';
import { signLibraryPhotos, type ImmichLibraryDeps } from './library';

/** How many photos one page of a month reads from Immich. */
export const LIBRARY_MONTH_PAGE = 100;

/** The months with photos, newest first; without `timeline.read` it is `forbidden` and the picker keeps the days and the search. */
export async function readLibraryMonths(deps: ImmichLibraryDeps): Promise<LibraryMonths> {
	const listed = await deps.gateway.timelineMonths();
	if (!listed.ok) return { state: listed.failure === 'forbidden' ? 'forbidden' : 'unreachable' };
	return { state: 'months', months: listed.value.filter(({ count }) => count > 0) };
}

/** One page of `month` on the camera's clock; the window reaches into neighbouring months, so a page may be short or empty, and only a null cursor ends it. */
export async function readLibraryMonth(
	deps: ImmichLibraryDeps,
	viewer: Viewer,
	month: string,
	cursor: string | null
): Promise<LibraryView> {
	const window = cameraDaysWindow(`${month}-01`, lastDayOf(month));
	const listed = await deps.gateway.takenAssets(window, 'oldest', LIBRARY_MONTH_PAGE, cursor);
	if (!listed.ok) return { state: 'unreachable' };
	const ofTheMonth = listed.value.assets.filter((asset) => cameraDayOf(asset)?.startsWith(month));
	return {
		state: 'month',
		month,
		photos: await signLibraryPhotos(deps.signer, viewer, ofTheMonth),
		nextCursor: listed.value.nextCursor
	};
}
