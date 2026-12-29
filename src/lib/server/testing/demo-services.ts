import type { Database } from 'bun:sqlite';
import { seedDemoData } from '../db/demo-seed';
import { ensureSearchIndex } from '../db/search-index';
import { seedRelationshipTypes } from '../db/seed';
import { fixedClock, sequentialIds } from '../domain/testing';
import type { ServicesWiring } from '../services/app-services';
import { testDb } from './test-db';

/** The demo seed's day, which the graph's clock stands at. */
export const DEMO_SERVICES_NOW = Date.UTC(2026, 11, 2, 12);

/** What `createServices` builds the whole graph from over the seeded demo household; `adjust` runs after the seed. */
export function demoServicesWiring(adjust?: (sqlite: Database) => void): ServicesWiring {
	const { sqlite, db } = testDb();
	ensureSearchIndex(sqlite);
	seedRelationshipTypes(db);
	const clock = fixedClock(DEMO_SERVICES_NOW);
	seedDemoData(db, { hashPassword: (password) => `stub:${password}`, clock });
	adjust?.(sqlite);
	return {
		config: {
			url: 'https://stella.example.test',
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
			immich: null,
			nextcloud: null,
			assistant: { mode: 'demo' },
			sessionSecret: 'a-session-secret',
			updateCheck: false,
			giftCurrency: 'CHF',
			productLookup: false,
			seedDemo: false,
			updateFeedUrl: '',
			mediaDir: '/nonexistent/stella-media'
		},
		db,
		sqlite,
		clock,
		ids: sequentialIds(),
		version: '1.0.0'
	};
}
