import type { Locale } from '../../i18n/locales';
import type { Clock } from '../clock';
import type { IdGenerator } from '../id';
import type { AuthUser, Role } from './accounts';
import { generateSessionToken, hashSessionToken } from './tokens';

// An admin's single-use, expiring link that lets one person create an account without SSO (docs/dev/02 §2.1); only the token's hash is stored, so the link is shown once.

/** How long a link stays good. */
export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** A link still waiting to be used, as the Members page lists it. */
export interface OpenInvitation {
	id: string;
	expiresAt: number;
	createdAt: number;
	createdByName: string;
}

export interface InvitationRow {
	id: string;
	householdId: string;
	role: Role;
	expiresAt: number;
	acceptedAt: number | null;
}

export interface NewInvitation {
	id: string;
	householdId: string;
	role: Role;
	tokenHash: string;
	createdBy: string;
	expiresAt: number;
	createdAt: number;
}

export interface InvitedAccount {
	id: string;
	name: string;
	email: string;
	passwordHash: string;
	locale: Locale;
}

export type AcceptOutcome =
	| { status: 'accepted'; householdId: string; role: Role }
	| { status: 'unusable' }
	| { status: 'email-taken' };

/** Persistence port; a Drizzle adapter implements it. */
export interface InvitationRepository {
	insert(invitation: NewInvitation): Promise<void>;
	/** The household's links not yet used and not yet expired at `now`, newest first. */
	listOpen(householdId: string, now: number): Promise<OpenInvitation[]>;
	/** Revokes an unused link of that household; whether there was one. */
	revoke(householdId: string, id: string): Promise<boolean>;
	findByTokenHash(tokenHash: string): Promise<InvitationRow | null>;
	/** In one transaction: claims the link (unused, unexpired at `now`) and creates the account in its household with its role. */
	accept(tokenHash: string, now: number, account: InvitedAccount): Promise<AcceptOutcome>;
}

export interface InvitationDeps {
	invitations: InvitationRepository;
	hashPassword: (password: string) => Promise<string>;
	clock: Clock;
	ids: IdGenerator;
}

export interface Inviter {
	id: string;
	householdId: string;
}

/** Makes a link for a new member; the raw token leaves only here. */
export async function createInvitation(
	deps: InvitationDeps,
	inviter: Inviter
): Promise<{ token: string; expiresAt: number }> {
	const token = generateSessionToken();
	const createdAt = deps.clock.now();
	const expiresAt = createdAt + INVITATION_TTL_MS;
	await deps.invitations.insert({
		id: deps.ids.next(),
		householdId: inviter.householdId,
		role: 'member',
		tokenHash: hashSessionToken(token),
		createdBy: inviter.id,
		expiresAt,
		createdAt
	});
	return { token, expiresAt };
}

export function listOpenInvitations(
	deps: Pick<InvitationDeps, 'invitations' | 'clock'>,
	householdId: string
): Promise<OpenInvitation[]> {
	return deps.invitations.listOpen(householdId, deps.clock.now());
}

export function revokeInvitation(
	deps: Pick<InvitationDeps, 'invitations'>,
	householdId: string,
	id: string
): Promise<boolean> {
	return deps.invitations.revoke(householdId, id);
}

/** `unknown` covers a token that never existed and a link an admin revoked. */
export type InvitationState = 'open' | 'expired' | 'used' | 'unknown';

export async function invitationState(
	deps: Pick<InvitationDeps, 'invitations' | 'clock'>,
	token: string
): Promise<InvitationState> {
	const row = await deps.invitations.findByTokenHash(hashSessionToken(token));
	if (!row) return 'unknown';
	if (row.acceptedAt !== null) return 'used';
	return row.expiresAt <= deps.clock.now() ? 'expired' : 'open';
}

export interface AcceptInput {
	name: string;
	email: string;
	password: string;
	locale: Locale;
}

/** Why a link did not make an account; `unusable` says nothing more, so a stranger learns nothing about a link's history. */
export class InvitationUnusableError extends Error {
	constructor() {
		super('This invitation is expired, used or revoked.');
		this.name = 'InvitationUnusableError';
	}
}

export class EmailTakenError extends Error {
	constructor() {
		super('An account with this email already exists.');
		this.name = 'EmailTakenError';
	}
}

/** Creates the account the link was made for; the link then never works again. */
export async function acceptInvitation(
	deps: InvitationDeps,
	token: string,
	input: AcceptInput
): Promise<AuthUser> {
	const id = deps.ids.next();
	const passwordHash = await deps.hashPassword(input.password);
	const outcome = await deps.invitations.accept(hashSessionToken(token), deps.clock.now(), {
		id,
		name: input.name,
		email: input.email,
		passwordHash,
		locale: input.locale
	});
	if (outcome.status === 'unusable') throw new InvitationUnusableError();
	if (outcome.status === 'email-taken') throw new EmailTakenError();
	return {
		id,
		householdId: outcome.householdId,
		email: input.email,
		name: input.name,
		role: outcome.role,
		locale: input.locale,
		selfContactId: null,
		blurPrivate: true
	};
}
