import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import {
	createLoginThrottle,
	createSetupAttempts,
	type AttemptLimiter,
	type LoginThrottle
} from '../auth/attempt-limiter';
import type { AccountDeps, AccountRepository } from '../auth/accounts';
import type { ApiTokenDeps } from '../auth/api-tokens';
import type { InvitationDeps } from '../auth/invitations';
import type { AuthorizationRequestDeps, CompleteLoginDeps } from '../auth/oidc/login';
import { SIGNED_OUT_PATH, type RpLogoutDeps } from '../auth/oidc/logout';
import { createOidcProvider } from '../auth/oidc/provider';
import { hashPassword, verifyPassword } from '../auth/password';
import type { SessionDeps } from '../auth/session';
import type { Clock } from '../clock';
import type { Config } from '../config';
import { createDrizzleAccountRepository } from '../db/account-repository';
import { createDrizzleApiImportRepository } from '../db/api-import-repository';
import { createDrizzleApiTokenRepository } from '../db/api-token-repository';
import { createDrizzleIdentityStore } from '../db/identity-store';
import { createDrizzleInvitationRepository } from '../db/invitation-repository';
import type * as schema from '../db/schema';
import { createDrizzleSessionRepository } from '../db/session-repository';
import type { ApiImportDeps } from '../domain/import/api/api-import';
import type { RunningBuild } from '../domain/household/whats-new';
import { activityWording } from '../i18n/activity-wording';
import type { IdGenerator } from '../id';

// The `auth` context (docs/dev/08 §8.3): accounts, sessions, API tokens and OIDC sign-in; a repository an edge reads sits under its plural noun, the rest are use-case `deps` named after their type.
export interface AuthServices {
	/** The sign-in methods the operator turned on; every sign-in edge refuses one that is off. */
	methods: AuthConfig['auth'];
	/** The edge's own reads: is anyone set up yet, and who is this user id. */
	accounts: AccountRepository;
	accountDeps: AccountDeps;
	/** Failed sign-ins per account and per address (docs/dev/04 §4.7). */
	loginThrottle: LoginThrottle;
	/** Wrong setup tokens per address. */
	setupAttempts: AttemptLimiter;
	/** Required by /setup when not empty. */
	setupToken: string;
	sessionDeps: SessionDeps;
	/** Single-use links that let a person join without SSO (docs/dev/02 §2.1). */
	invitationDeps: InvitationDeps;
	apiTokenDeps: ApiTokenDeps;
	apiImportDeps: ApiImportDeps;
	authorizationRequestDeps: AuthorizationRequestDeps;
	completeLoginDeps: CompleteLoginDeps;
	/** RP-initiated logout; the redirect target must be registered at the provider. */
	rpLogoutDeps: RpLogoutDeps;
}

/** The part of the configuration the auth context reads. */
export type AuthConfig = Pick<Config, 'url' | 'auth' | 'oidc'> &
	Partial<Pick<Config, 'setupToken'>>;

export interface AuthWiring {
	config: AuthConfig;
	db: BunSQLiteDatabase<typeof schema>;
	clock: Clock;
	ids: IdGenerator;
	/** The running build, whose version a new account starts at (docs/dev/09 §9.4). */
	build?: () => RunningBuild;
}

export function createAuthServices({ config, db, clock, ids, build }: AuthWiring): AuthServices {
	const { oidc } = config;
	const runningVersion = () => build?.().version ?? null;
	const accounts = createDrizzleAccountRepository(db, runningVersion);
	// One provider for sign-in, its callback and sign-out: it keeps the discovery document an hour.
	const provider = createOidcProvider(
		{
			issuer: oidc.issuer,
			clientId: oidc.clientId,
			clientSecret: oidc.clientSecret,
			redirectUri: oidc.redirectUri
		},
		{ clock }
	);

	return {
		methods: config.auth,
		accounts,
		accountDeps: { accounts, ids, hashPassword, verifyPassword },
		loginThrottle: createLoginThrottle(clock),
		setupAttempts: createSetupAttempts(clock),
		setupToken: config.setupToken ?? '',
		sessionDeps: { sessions: createDrizzleSessionRepository(db), clock },
		invitationDeps: {
			invitations: createDrizzleInvitationRepository(db, runningVersion),
			hashPassword,
			clock,
			ids
		},
		apiTokenDeps: { tokens: createDrizzleApiTokenRepository(db), clock, ids },
		apiImportDeps: { imports: createDrizzleApiImportRepository(db, activityWording), clock, ids },
		authorizationRequestDeps: {
			provider,
			config: { clientId: oidc.clientId, redirectUri: oidc.redirectUri, scopes: oidc.scopes }
		},
		completeLoginDeps: {
			provider,
			identities: createDrizzleIdentityStore(db, ids, oidc.providerName, runningVersion),
			policy: {
				allowedGroups: oidc.allowedGroups,
				adminGroups: oidc.adminGroups,
				allowedEmails: oidc.allowedEmails,
				jitProvision: oidc.jitProvision,
				linkByEmail: oidc.linkByEmail,
				syncRoles: oidc.syncRoles,
				syncProfile: oidc.syncProfile
			},
			clock
		},
		rpLogoutDeps: {
			provider,
			enabled: config.auth.oidc && oidc.rpLogout,
			clientId: oidc.clientId,
			postLogoutRedirectUri: `${config.url}${SIGNED_OUT_PATH}`
		}
	};
}
