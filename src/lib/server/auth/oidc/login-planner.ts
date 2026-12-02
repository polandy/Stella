import { mapRole } from './authorization';
import type { LoginPlan, OidcClaims, OidcLookups, OidcPolicy, ProfilePatch } from './types';

// Maps an authorized OIDC identity to an account (docs/dev/02 §2.1.2): reuse, link by email, provision or deny; assumes `isAuthorized` already passed.

function profileFrom(claims: OidcClaims): ProfilePatch {
	return {
		name: claims.name ?? claims.email ?? claims.subject,
		email: claims.email ?? ''
	};
}

export function planLogin(claims: OidcClaims, lookups: OidcLookups, policy: OidcPolicy): LoginPlan {
	const role = mapRole(claims.groups, policy.adminGroups);
	const roleSync = policy.syncRoles ? role : null;
	const profileSync = policy.syncProfile ? profileFrom(claims) : null;

	// A removed member is turned away before any sync, and their email links nobody new: a restore is the way back (docs/dev/02 §2.1).
	if (lookups.existingUser?.removed || lookups.userByEmail?.removed) {
		return { action: 'deny', reason: 'removed' };
	}

	if (lookups.existingUser) {
		return {
			action: 'use-existing',
			userId: lookups.existingUser.id,
			role: roleSync,
			profile: profileSync
		};
	}

	if (policy.linkByEmail && claims.emailVerified && lookups.userByEmail) {
		return { action: 'link', userId: lookups.userByEmail.id, role: roleSync, profile: profileSync };
	}

	if (policy.jitProvision) {
		return { action: 'provision', role, profile: profileFrom(claims) };
	}

	return { action: 'deny', reason: 'no-account' };
}
