import type { ImmichAsset, ImmichTakenWindow } from './gateway';

/** The widest offsets (UTC−12, UTC+14): Immich filters on the instant, so a camera-clock day is asked for this much wider. */
export const MAX_OFFSET_MS = 14 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

const instant = (ms: number) => new Date(ms).toISOString();

/** The instants any photo taken from `first` to `last` (`YYYY-MM-DD`, both included) lies within. */
export function cameraDaysWindow(first: string, last: string): ImmichTakenWindow {
	return {
		from: instant(Date.parse(`${first}T00:00:00Z`) - MAX_OFFSET_MS),
		before: instant(Date.parse(`${last}T00:00:00Z`) + DAY_MS + MAX_OFFSET_MS)
	};
}

/** The day a photo was taken on the camera's clock, or null when Immich does not say. */
export const cameraDayOf = (asset: ImmichAsset): string | null =>
	asset.takenAt?.slice(0, 10) ?? null;
