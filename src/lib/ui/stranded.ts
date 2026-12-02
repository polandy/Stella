/** Where a dead address was meant to go, for the error screen's way back; any failure other than *not found* is `failed`. */
export type StrandedPlace = 'person' | 'circle' | 'immich' | 'settings' | 'elsewhere' | 'failed';

export function strandedPlace(status: number, pathname: string): StrandedPlace {
	if (status !== 404) return 'failed';
	const [first, second] = pathname.split('/').filter(Boolean);
	if (first === 'contacts') return 'person';
	if (first === 'circles') return 'circle';
	if (first === 'settings') return second === 'immich' ? 'immich' : 'settings';
	return 'elsewhere';
}
