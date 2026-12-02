import { LOCALES } from './locales';
import { loadCatalog } from './translate';

// Unit tests build translators at module scope, so every language is loaded before the first test file, as `init` does for the server.
await Promise.all(LOCALES.map((locale) => loadCatalog(locale)));
