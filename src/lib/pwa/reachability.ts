// Not `navigator.onLine`: a phone on mobile data is online but cannot reach Stella; only the worker knows, so it reports and the page asks on load; malformed messages are rejected.

/** A page asking the worker where things stand, because it has just been opened. */
export const ASK_REACHABILITY = 'stella:reachability?';

/** A page telling the worker something changed with no request to notice; the worker reports only if the answer changed. */
export const CHECK_REACHABILITY = 'stella:reachability!';

/** Carries what the page saw, since the worker's own `navigator.onLine` lags behind the page's events. */
export interface ReachabilityCheck {
	type: typeof CHECK_REACHABILITY;
	deviceOnline: boolean;
}

/** The check a page sends when `deviceOnline` is what its `navigator.onLine` says now. */
export function checkMessage(deviceOnline: boolean): ReachabilityCheck {
	return { type: CHECK_REACHABILITY, deviceOnline };
}

/** The check in a `message` event's data, or null; a previous build's page sends the bare string, so `deviceOnline` is null. */
export function readCheck(data: unknown): { deviceOnline: boolean | null } | null {
	if (data === CHECK_REACHABILITY) return { deviceOnline: null };
	if (typeof data !== 'object' || data === null) return null;
	const message = data as Record<string, unknown>;
	if (message.type !== CHECK_REACHABILITY || typeof message.deviceOnline !== 'boolean') return null;
	return { deviceOnline: message.deviceOnline };
}

/** What the worker asks to find out: public, cheap, and a 503 while the database cannot save. */
export const PROBE_PATH = '/healthz';

/** The worker's answer, sent in reply and again whenever it changes. */
export const REPORT_REACHABILITY = 'stella:reachability';

/** What the worker tells the pages it controls. */
export interface ReachabilityReport {
	type: typeof REPORT_REACHABILITY;
	/** Whether the last request the worker made actually got through to Stella. */
	reachable: boolean;
	/** When the page on screen was kept (epoch ms); null when from Stella or of unknown age; absent from an older build's worker. */
	keptAt?: number | null;
}

/** Whether `data` off a `message` event is a report, rather than anything else on the channel. */
export function isReachabilityReport(data: unknown): data is ReachabilityReport {
	if (typeof data !== 'object' || data === null) return false;
	const message = data as Record<string, unknown>;
	return (
		message.type === REPORT_REACHABILITY &&
		typeof message.reachable === 'boolean' &&
		(message.keptAt === undefined || message.keptAt === null || typeof message.keptAt === 'number')
	);
}

/** How the health check was answered, as far as the verdict needs it; null when it was not. */
export interface ProbeAnswer {
	ok: boolean;
	type: ResponseType;
	/** The parsed JSON body, or whatever else came back in its place. */
	body: unknown;
}

/** A device with no network is believed at once (flight mode can hang), one that says online is not; only Stella's health answer counts, not a Wi-Fi login page's 200. */
export function probeSays(check: { deviceOnline: boolean; answer: ProbeAnswer | null }): boolean {
	const { deviceOnline, answer } = check;
	if (!deviceOnline || answer === null) return false;
	if (!answer.ok || answer.type !== 'basic') return false;
	const body = answer.body;
	return (
		typeof body === 'object' && body !== null && (body as Record<string, unknown>).status === 'ok'
	);
}
