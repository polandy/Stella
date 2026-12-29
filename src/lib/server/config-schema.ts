import * as v from 'valibot';

// Its own module so `src/env.ts` can declare the keys without importing `$app/env/private`; the cross checks are `config.ts`.

const boolFrom = (fallback: boolean) =>
	v.pipe(
		v.optional(v.string(), fallback ? 'true' : 'false'),
		v.transform((s) => s.toLowerCase() === 'true' || s === '1')
	);

const csvFrom = v.pipe(
	v.optional(v.string(), ''),
	v.transform((s) =>
		s
			.split(',')
			.map((x) => x.trim())
			.filter(Boolean)
	)
);

export const RawSchema = v.object({
	STELLA_URL: v.optional(v.string(), 'http://localhost:5173'),
	DATABASE_PATH: v.optional(v.string(), './data/stella.db'),
	MEDIA_DIR: v.optional(v.string(), './data/media'),
	SESSION_SECRET: v.optional(v.string(), 'dev-insecure-secret-change-me'),

	AUTH_LOCAL_ENABLED: boolFrom(true),
	AUTH_OIDC_ENABLED: boolFrom(false),

	// When set, /setup asks for it before it creates the first admin (docs/user/install.md); empty means no token.
	SETUP_TOKEN: v.optional(v.string(), ''),

	// One line per event and per request, as text or JSON; `LOG_LEVEL` drops what is below it (docs/dev/07 §7.4).
	LOG_FORMAT: v.optional(v.picklist(['text', 'json']), 'text'),
	LOG_LEVEL: v.optional(v.picklist(['error', 'warn', 'info']), 'info'),

	// Serve the /settings/debug workbench from a build too; off by default, since they are untranslated diagnostics.
	DEBUG_PAGES: boolFrom(false),

	// Seed the demo dataset on startup (test phase only); idempotent.
	SEED_DEMO: boolFrom(false),

	// Appended to a gift's amount, nothing converted (docs/dev/02 §2.25.16); empty shows the number alone, unset is CHF.
	GIFT_CURRENCY: v.optional(v.string(), 'CHF'),

	// A daily check for a newer release (docs/dev/02 §2.17.1), the only request an instance makes on its own; on unless false.
	UPDATE_CHECK: boolFrom(true),

	// Look a product code up at the German National Library and UPCitemdb (docs/dev/02 §2.25.17): sends the code out, so off unless true.
	PRODUCT_LOOKUP: boolFrom(false),

	// Empty means Stella's own releases; a fork points it at its own, e2e at a stub (docs/dev/07 §7.4).
	UPDATE_FEED_URL: v.optional(v.string(), ''),

	// Immich (docs/dev/02 §2.24): URL and key together or not at all; IMMICH_PUBLIC_URL for browser links defaults to IMMICH_URL; IMMICH_DEMO is an in-memory stand-in (SEED_DEMO only).
	IMMICH_URL: v.optional(v.string(), ''),
	IMMICH_PUBLIC_URL: v.optional(v.string(), ''),
	IMMICH_API_KEY: v.optional(v.string(), ''),
	IMMICH_DEMO: boolFrom(false),

	// The linked Nextcloud book (docs/dev/02 §2.16.3): all three or none, the app password stays out of the database; NEXTCLOUD_DEMO is in-memory (SEED_DEMO only).
	NEXTCLOUD_ADDRESS_BOOK_URL: v.optional(v.string(), ''),
	NEXTCLOUD_USER: v.optional(v.string(), ''),
	NEXTCLOUD_APP_PASSWORD: v.optional(v.string(), ''),
	NEXTCLOUD_DEMO: boolFrom(false),

	// The assistant's OpenAI-compatible model (docs/dev/02 §2.28), absent without it; model defaults to gemma4:26b-a4b, the key goes as Bearer, `default` skips temperature/effort, the timeout is in seconds; STELLA_ASSISTANT_DEMO is scripted (SEED_DEMO only).
	STELLA_ASSISTANT_URL: v.optional(v.string(), ''),
	STELLA_ASSISTANT_MODEL: v.optional(v.string(), ''),
	STELLA_ASSISTANT_API_KEY: v.optional(v.string(), ''),
	STELLA_ASSISTANT_TEMPERATURE: v.optional(v.string(), ''),
	STELLA_ASSISTANT_REASONING_EFFORT: v.optional(v.string(), ''),
	STELLA_ASSISTANT_TIMEOUT: v.optional(v.string(), ''),
	STELLA_ASSISTANT_DEMO: boolFrom(false),

	OIDC_ISSUER: v.optional(v.string(), ''),
	OIDC_CLIENT_ID: v.optional(v.string(), ''),
	OIDC_CLIENT_SECRET: v.optional(v.string(), ''),
	OIDC_REDIRECT_URI: v.optional(v.string(), ''),
	OIDC_SCOPES: v.optional(v.string(), 'openid profile email groups'),
	OIDC_PROVIDER_NAME: v.optional(v.string(), 'authelia'),
	OIDC_ALLOWED_GROUPS: csvFrom,
	OIDC_ADMIN_GROUPS: csvFrom,
	OIDC_ALLOWED_EMAILS: csvFrom,
	OIDC_JIT_PROVISION: boolFrom(true),
	OIDC_LINK_BY_EMAIL: boolFrom(true),
	OIDC_SYNC_ROLES: boolFrom(true),
	OIDC_SYNC_PROFILE: boolFrom(true),
	OIDC_RP_LOGOUT: boolFrom(true)
});

/** `.env.example` and docs/dev/04 §4.5 list each one. */
export const configKeys = Object.keys(RawSchema.entries);
