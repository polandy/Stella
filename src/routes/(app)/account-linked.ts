// The one-time notice after a sign-in linked an account by e-mail (docs/dev/02 §2.1.2): the callback leaves a flag cookie, the app shell takes it, so no cached page can repeat it.

/** The same name as in `src/lib/server/auth/cookies.ts`, which the browser cannot import; the callback's `link.test.ts` holds them together. */
export const ACCOUNT_LINKED_COOKIE = 'stella_account_linked';

/** How long the notice stands: it is longer than *Saved* and opens under the welcome. */
export const ACCOUNT_LINKED_NOTICE_MS = 20_000;

/** Whether the flag was set; taking it removes it. */
export function takeAccountLinked(page: { cookie: string }): boolean {
	const set = page.cookie.split('; ').some((pair) => pair.startsWith(`${ACCOUNT_LINKED_COOKIE}=`));
	if (set) page.cookie = `${ACCOUNT_LINKED_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
	return set;
}
