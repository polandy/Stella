import { isWholeDay } from '../../../dates/calendar';
import {
	IMMICH_MEMORY_PAGE,
	type ImmichMemories,
	type ImmichMemoryPage,
	type ImmichMemoryPhoto
} from '../../../immich/on-this-day';
import { immichPhotoUrl } from '../../../immich/web-link';
import { memoryDaysFor } from '../../../memories/memories';
import type { Viewer } from '../../access/visibility';
import { cameraDayOf, cameraDaysWindow } from '../immich/camera-day';
import type { ImmichAsset, ImmichGateway } from '../immich/gateway';
import { LIBRARY_DAY_LIMIT, signLibraryPhotos } from '../immich/library';
import type { ImmichMediaSigner } from '../immich/signed-media';

// *On this day* from Immich (docs/dev/02 §2.12.1): every photo on the day's date in earlier years, whoever is in it, signed for the viewer's household (§2.24.9); read apart from `memoriesOn` so Home never waits on Immich.

export interface ImmichMemoryDeps {
	gateway: Pick<ImmichGateway, 'takenAssets'>;
	signer: ImmichMediaSigner;
	publicUrl: string;
}

/** A camera that lost its clock dates photos to 1970 or year 1; without this floor the look-back would ask once per year since. */
const IMMICH_MEMORY_FIRST_YEAR = 1990;

type YearRead = { ok: true; assets: ImmichAsset[] } | { ok: false };

/** Every earlier year with a photo on `day`'s date, newest first, back to the oldest photo but never before `IMMICH_MEMORY_FIRST_YEAR`; one call for that photo, then one per year, all at once. */
export async function immichMemoriesOn(
	deps: ImmichMemoryDeps,
	viewer: Viewer,
	day: string
): Promise<ImmichMemories> {
	const oldest = await deps.gateway.takenAssets({ from: null, before: null }, 'oldest', 1, null);
	if (!oldest.ok) return { state: 'unreachable' };
	const oldestDay = oldest.value.assets.map(cameraDayOf).at(0);
	if (!oldestDay) return { state: 'years', years: [] };

	const years: number[] = [];
	const firstYear = Math.max(yearOf(oldestDay), IMMICH_MEMORY_FIRST_YEAR);
	for (let year = yearOf(day) - 1; year >= firstYear; year--) years.push(year);
	const reads = await Promise.all(years.map((year) => readYear(deps, day, year)));
	const found: { year: number; assets: ImmichAsset[] }[] = [];
	for (const [at, read] of reads.entries()) {
		if (!read.ok) return { state: 'unreachable' };
		if (read.assets.length > 0) found.push({ year: years[at], assets: read.assets });
	}
	return {
		state: 'years',
		years: await Promise.all(
			found.map(async ({ year, assets }) => ({
				year,
				photos: await signed(deps, viewer, year, assets.slice(0, IMMICH_MEMORY_PAGE)),
				total: assets.length
			}))
		)
	};
}

/** A further page of one earlier year, from the `from`-th photo on — for *Show more*. */
export async function immichMemoryPage(
	deps: ImmichMemoryDeps,
	viewer: Viewer,
	day: string,
	year: number,
	from: number
): Promise<ImmichMemoryPage> {
	if (year >= yearOf(day) || year < IMMICH_MEMORY_FIRST_YEAR)
		return { state: 'photos', photos: [] };
	const read = await readYear(deps, day, year);
	if (!read.ok) return { state: 'unreachable' };
	const page = read.assets.slice(from, from + IMMICH_MEMORY_PAGE);
	return { state: 'photos', photos: await signed(deps, viewer, year, page) };
}

const yearOf = (day: string): number => Number(day.slice(0, 4));

/** The photos `year` took on the days `day` remembers, latest first; 28 February also remembers the 29th (`memoryDaysFor`), asked only in a leap year. */
async function readYear(deps: ImmichMemoryDeps, day: string, year: number): Promise<YearRead> {
	const days = memoryDaysFor(day)
		.map((monthDay) => `${year}-${monthDay}`)
		.filter(isWholeDay);
	if (days.length === 0) return { ok: true, assets: [] };
	const listed = await deps.gateway.takenAssets(
		cameraDaysWindow(days[0], days[days.length - 1]),
		'newest',
		LIBRARY_DAY_LIMIT,
		null
	);
	if (!listed.ok) return { ok: false };
	const assets = listed.value.assets
		.filter((asset) => days.includes(cameraDayOf(asset) ?? ''))
		.toSorted((a, b) => (b.takenAt ?? '').localeCompare(a.takenAt ?? ''));
	return { ok: true, assets };
}

async function signed(
	deps: ImmichMemoryDeps,
	viewer: Viewer,
	year: number,
	assets: readonly ImmichAsset[]
): Promise<ImmichMemoryPhoto[]> {
	const photos = await signLibraryPhotos(deps.signer, viewer, assets);
	return photos.map((photo) => ({
		...photo,
		year,
		openUrl: immichPhotoUrl(deps.publicUrl, photo.id)
	}));
}
