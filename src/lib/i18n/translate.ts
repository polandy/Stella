import { en } from './messages/en';
import { DEFAULT_LOCALE, type Locale } from './locales';

// A message that needs values is a function, so the compiler checks its parameters.

/** The shape every catalogue has: English is the source of truth for the key set. */
export type Messages = typeof en;

/** A dotted message name, e.g. `nav.people`. */
export type MessageKey = keyof Messages;

/** The parameters a message takes: none for a plain string, one object for a function. */
export type MessageParams<K extends MessageKey> = Messages[K] extends (params: infer P) => string
	? [P]
	: [];

/** Looks a message up in the viewer's language and fills in its parameters. */
export type Translate = <K extends MessageKey>(key: K, ...params: MessageParams<K>) => string;

/** Fetches one language's catalogue. */
type CatalogLoader = () => Promise<Messages>;

/** Loading a language, and translating in one that is loaded. */
interface Catalogs {
	/** Makes a language translatable; resolves at once for one already here. */
	loadCatalog(locale: Locale): Promise<void>;
	/** Falls back to English for a missing message; throws for a key missing everywhere or a language not loaded yet (that would be a hydration mismatch). */
	createTranslator(locale: Locale): Translate;
}

/** The fallback is always loaded; other languages load on first ask. Exported for its tests. */
export function createCatalogs(
	fallback: Messages,
	loaders: Partial<Record<Locale, CatalogLoader>>
): Catalogs {
	const loaded = new Map<Locale, Messages>([[DEFAULT_LOCALE, fallback]]);
	const inFlight = new Map<Locale, Promise<void>>();
	const translators = new Map<Locale, Translate>();

	function loadCatalog(locale: Locale): Promise<void> {
		const loader = loaders[locale];
		if (loaded.has(locale) || !loader) return Promise.resolve();
		const pending = inFlight.get(locale);
		if (pending) return pending;

		const loading = loader().then(
			(messages) => {
				loaded.set(locale, messages);
				inFlight.delete(locale);
			},
			(reason: unknown) => {
				// Forget the failure, so the next navigation can try the download again.
				inFlight.delete(locale);
				throw reason;
			}
		);
		inFlight.set(locale, loading);
		return loading;
	}

	function createTranslator(locale: Locale): Translate {
		const cached = translators.get(locale);
		if (cached) return cached;

		const catalog = loaded.get(locale);
		if (!catalog && loaders[locale]) {
			throw new Error(
				`The "${locale}" catalogue is not loaded yet: await loadCatalog('${locale}') first.`
			);
		}
		// A language with no catalogue at all is answered in English wholesale.
		const messages = catalog ?? fallback;
		const translate = (<K extends MessageKey>(key: K, ...params: MessageParams<K>): string => {
			const message = messages[key] ?? fallback[key];
			if (message === undefined) throw new Error(`Unknown message key: ${String(key)}`);
			return typeof message === 'function'
				? (message as (values: unknown) => string)(params[0])
				: message;
		}) as Translate;

		translators.set(locale, translate);
		return translate;
	}

	return { loadCatalog, createTranslator };
}

// English is static as the fallback and the type; German is its own chunk, awaited by the root `+layout.ts` before hydration.
const catalogs = createCatalogs(en, {
	de: () => import('./messages/de').then((module) => module.de)
});

/** Fetches a language's catalogue; `createTranslator` refuses a language until this settles. */
export const loadCatalog = catalogs.loadCatalog;

/** The translator for one language whose catalogue is loaded (English always is). */
export const createTranslator = catalogs.createTranslator;

/** Whether a name — often built from a database value — is a message Stella knows. */
export function hasMessage(name: string): name is MessageKey {
	return Object.hasOwn(en, name);
}

/** Identity on a key, so a Valibot message key is checked by the compiler. */
export function messageKey(name: MessageKey): MessageKey {
	return name;
}
