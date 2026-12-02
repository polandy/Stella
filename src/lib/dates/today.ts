// Off the injected clock (docs/dev/08 §8.2), in the process's zone, the household's, which is why `TZ` is pinned in tests.

const pad = (n: number) => String(n).padStart(2, '0');

/** The calendar day of an instant (epoch ms) as `YYYY-MM-DD`. */
export function dayOfInstant(ms: number): string {
	const d = new Date(ms);
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The clock's calendar day as `YYYY-MM-DD`. */
export function todayFor(clock: { now(): number }): string {
	return dayOfInstant(clock.now());
}

/** A kept page may be days old: the device's day only ever moves it forward; without one (server) the rendered day, so both renders agree. */
export function writersDay(rendered: string, device: string | null): string {
	return device !== null && device > rendered ? device : rendered;
}

/** The device's calendar day as `YYYY-MM-DD`; `en-CA` spells it so on the local calendar. */
export function deviceDay(): string {
	return new Date().toLocaleDateString('en-CA');
}
