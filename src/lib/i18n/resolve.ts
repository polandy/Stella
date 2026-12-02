import { isLocale, negotiateLocale, type Locale } from './locales';

/** Everything a request can say about the language its sender wants. */
export interface LocaleSignals {
	/** The signed-in user's stored preference, if there is one. */
	user?: Locale | null;
	/** The choice an anonymous visitor made earlier, from the language cookie. */
	cookie?: string | null;
	/** The browser's `Accept-Language` header. */
	acceptLanguage?: string | null;
}

/** The profile wins (it follows the person between devices), then the cookie, then the browser. */
export function resolveLocale(signals: LocaleSignals): Locale {
	if (signals.user) return signals.user;
	if (isLocale(signals.cookie)) return signals.cookie;
	return negotiateLocale(signals.acceptLanguage);
}
