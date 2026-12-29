import type { Config } from '../config';

// A complete, valid configuration with local sign-in only, nothing optional linked and no secret worth guarding; a test names only what it is about.
export function testConfig(overrides: Partial<Config> = {}): Config {
	return {
		url: 'https://stella.example.test',
		databasePath: ':memory:',
		mediaDir: '/tmp/stella-test-media',
		importDir: '/tmp/stella-test-import',
		sessionSecret: 'a-session-secret',
		isProd: false,
		setupToken: '',
		seedDemo: false,
		logFormat: 'text',
		logLevel: 'info',
		debugPages: false,
		giftCurrency: 'CHF',
		updateCheck: false,
		productLookup: false,
		updateFeedUrl: '',
		immich: null,
		nextcloud: null,
		assistant: null,
		auth: { local: true, oidc: false },
		oidc: {
			issuer: '',
			clientId: '',
			clientSecret: '',
			redirectUri: '',
			scopes: 'openid',
			providerName: 'authelia',
			allowedGroups: [],
			adminGroups: [],
			allowedEmails: [],
			jitProvision: false,
			linkByEmail: false,
			syncRoles: false,
			syncProfile: false,
			rpLogout: false
		},
		...overrides
	};
}
