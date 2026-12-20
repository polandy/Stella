import type { Locale } from '#lib/i18n/locales.js';
import type { AuthUser } from '#lib/server/auth/accounts.js';
import type { ApiAccess } from '#lib/server/auth/api-tokens.js';
import type { AppServices } from '#lib/server/services/app-services.js';

declare global {
	namespace App {
		interface Error {
			message: string;
			/** The request's id when the error was ours, so the member can quote it (docs/dev/04 §4.4). */
			requestId?: string;
		}
		interface Locals {
			/** The signed-in user, or null when the request is unauthenticated. */
			user: AuthUser | null;
			/** What the request's API token may do; null on a page, where the session cookie signs in. */
			apiAccess: ApiAccess | null;
			/** The language this request is answered in (docs/dev/02 §2.19). */
			locale: Locale;
			/** This request's id in the log: the proxy's `X-Request-Id`, or one made up (docs/dev/04 §4.4). */
			requestId: string;
			/** The composition root's object graph, built once per process (docs/dev/08 §8.3). */
			services: AppServices;
		}
		// interface PageData {}
		interface PageState {
			/** The phone's composer sheet, opened without a round trip (docs/dev/02 §2.22.1). */
			compose?: boolean;
		}
		// interface Platform {}
	}
}

export {};
