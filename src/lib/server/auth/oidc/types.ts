import type { Role } from '../accounts';

// Pure data of the relying party (docs/dev/02 §2.1.2, docs/dev/04 §4.4), no library types.

export interface OidcClaims {
	issuer: string;
	subject: string;
	email: string | null;
	emailVerified: boolean;
	name: string | null;
	groups: string[];
}

/** Derived from configuration. */
export interface OidcPolicy {
	/** Empty: any authenticated user. */
	allowedGroups: string[];
	adminGroups: string[];
	/** Empty: no email restriction. */
	allowedEmails: string[];
	/** Create a user on first login when no account matches. */
	jitProvision: boolean;
	/** On first login, link to an existing local user by verified email. */
	linkByEmail: boolean;
	/** Re-apply group→role mapping on every login. */
	syncRoles: boolean;
	/** Refresh name/email from claims on every login. */
	syncProfile: boolean;
}

/** A user an incoming identity matched, and whether an admin removed them (docs/dev/02 §2.1). */
export interface KnownUser {
	id: string;
	removed: boolean;
}

export interface OidcLookups {
	/** By (issuer, subject). */
	existingUser: KnownUser | null;
	/** By claim email, for first-login linking. */
	userByEmail: KnownUser | null;
}

export interface ProfilePatch {
	name: string;
	email: string;
}

/** How many of each credential a link by e-mail removed (docs/dev/02 §2.1.2). */
export interface ClosedCredentials {
	/** 1 or 0: an account has at most one. */
	passwords: number;
	sessions: number;
	apiTokens: number;
	calendarLinks: number;
}

/** The login page says it. */
export type LoginDenial = 'not-authorized' | 'no-account' | 'removed';

/** The orchestrator carries it out. */
export type LoginPlan =
	| { action: 'deny'; reason: LoginDenial }
	| { action: 'use-existing'; userId: string; role: Role | null; profile: ProfilePatch | null }
	| { action: 'link'; userId: string; role: Role | null; profile: ProfilePatch | null }
	| { action: 'provision'; role: Role; profile: ProfilePatch };
