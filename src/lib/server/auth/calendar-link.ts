import {
	SessionEndedError,
	type ApiTokenDeps,
	type ApiTokenRecord,
	type TokenRequester
} from './api-tokens';
import { generateSessionToken, hashSessionToken } from './tokens';

// The secret in a member's `/cal/<secret>.ics` (docs/dev/02 §2.13.4): a token of its own scope opening only their feed; hashed, one per member, no last day, so a subscription never lapses silently.

/** Where the feeds live; the only paths a calendar link opens. */
export const CALENDAR_PATH_PREFIX = '/cal/';

/** What every calendar link's secret starts with, so a leaked one is recognisable. */
const LINK_PREFIX = 'stellacal_';

/** The name it carries in the token table; nobody chooses it. */
const LINK_NAME = 'Calendar';

/** As Settings shows it, without the secret, which is gone. */
export interface CalendarLinkSummary {
	createdAt: number;
	lastUsedAt: number | null;
}

/** Replaces the member's link; the returned secret is the only time it is seen. */
export async function issueCalendarLink(
	deps: ApiTokenDeps,
	{ userId, sessionId }: TokenRequester
): Promise<string> {
	const token = LINK_PREFIX + (deps.generateSecret ?? generateSessionToken)();
	const record: ApiTokenRecord = {
		id: deps.ids.next(),
		userId,
		name: LINK_NAME,
		tokenHash: hashSessionToken(token),
		scope: 'calendar',
		access: 'read',
		createdAt: deps.clock.now(),
		expiresAt: null,
		lastUsedAt: null
	};
	if (!(await deps.tokens.replaceForUser(record, sessionId))) throw new SessionEndedError();
	return token;
}

/** The member's calendar link, or null when they have none. */
export async function calendarLinkOf(
	deps: ApiTokenDeps,
	userId: string
): Promise<CalendarLinkSummary | null> {
	const [link] = await deps.tokens.listForUser(userId, 'calendar');
	return link ? { createdAt: link.createdAt, lastUsedAt: link.lastUsedAt } : null;
}

/** Withdraw at once; false when they had none. */
export function revokeCalendarLink(deps: ApiTokenDeps, userId: string): Promise<boolean> {
	return deps.tokens.deleteScopeForUser(userId, 'calendar');
}

/** The member whose feed this secret opens, or null when it is unknown or withdrawn. */
export async function authenticateCalendarLink(
	deps: ApiTokenDeps,
	token: string
): Promise<string | null> {
	if (!token.startsWith(LINK_PREFIX)) return null;
	const record = await deps.tokens.findByHash(hashSessionToken(token));
	if (!record || record.scope !== 'calendar') return null;
	await deps.tokens.touch(record.id, deps.clock.now());
	return record.userId;
}
