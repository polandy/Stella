/** The warning for a server that runs in UTC, whose "today" then turns over at the wrong hour for the household; null for any other zone. */
export function utcZoneWarning(zone: string): string | null {
	if (zone !== 'UTC' && zone !== 'Etc/UTC') return null;
	return 'The server runs in UTC, so a day turns over at the wrong hour for the household. Set TZ in .env, e.g. TZ=Europe/Zurich.';
}
