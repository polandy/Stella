import { fail, redirect } from '@sveltejs/kit';
import { requestSessionId } from '#lib/server/auth/cookies.js';
import { requireUser } from '#lib/server/auth/guards.js';
import * as v from 'valibot';
import {
	API_TOKEN_ACCESS,
	API_TOKEN_DEFAULT_ACCESS,
	API_TOKEN_DEFAULT_LIFETIME_DAYS,
	API_TOKEN_LIFETIMES_DAYS,
	API_TOKEN_NAME_MAX,
	EmptyApiTokenNameError,
	issueRandomApiToken,
	listApiTokens,
	revokeApiToken,
	SessionEndedError,
	type ApiTokenLifetime
} from '#lib/server/auth/api-tokens.js';
import { say, translator } from '#lib/server/i18n/say.js';
import type { Actions, PageServerLoad } from './$types';

// A member's own API tokens (docs/dev/02 §2.16.1): a token acts as its maker, so nobody — an admin included — mints or withdraws one for someone else; revoking has no undo, since a grace period would be a window for whoever holds a leaked token.

const CreateSchema = v.object({
	name: v.pipe(v.string(), v.maxLength(API_TOKEN_NAME_MAX)),
	lifetimeDays: v.pipe(v.string(), v.transform(Number), v.picklist(API_TOKEN_LIFETIMES_DAYS)),
	access: v.picklist(API_TOKEN_ACCESS)
});

const RevokeSchema = v.object({ tokenId: v.pipe(v.string(), v.minLength(1)) });

function requireMember(locals: App.Locals) {
	const user = requireUser(locals);
	return user;
}

export const load: PageServerLoad = async ({ locals }) => {
	const user = requireMember(locals);
	const deps = locals.services.auth.apiTokenDeps;
	const now = deps.clock.now();
	const tokens = (await listApiTokens(deps, user.id)).map((token) => ({
		...token,
		expired: token.expiresAt <= now
	}));
	return {
		tokens,
		lifetimes: [...API_TOKEN_LIFETIMES_DAYS],
		defaultLifetime: API_TOKEN_DEFAULT_LIFETIME_DAYS,
		accessLevels: [...API_TOKEN_ACCESS],
		defaultAccess: API_TOKEN_DEFAULT_ACCESS,
		nameMax: API_TOKEN_NAME_MAX
	};
};

export const actions: Actions = {
	create: async ({ request, cookies, locals }) => {
		const user = requireMember(locals);
		const parsed = v.safeParse(CreateSchema, Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { error: say(locals, 'errors.form.checkAndRetry') });
		const requester = { userId: user.id, sessionId: requestSessionId(cookies) };
		try {
			const { token } = await issueRandomApiToken(locals.services.auth.apiTokenDeps, requester, {
				name: parsed.output.name,
				lifetimeDays: parsed.output.lifetimeDays as ApiTokenLifetime,
				access: parsed.output.access
			});
			return {
				created: { token, name: parsed.output.name.trim(), access: parsed.output.access }
			};
		} catch (err) {
			if (err instanceof EmptyApiTokenNameError) {
				return fail(400, { error: err.phrase(translator(locals)) });
			}
			if (err instanceof SessionEndedError) throw redirect(303, '/login');
			throw err;
		}
	},

	revoke: async ({ request, locals }) => {
		const user = requireMember(locals);
		const parsed = v.safeParse(RevokeSchema, Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { error: say(locals, 'errors.form.checkAndRetry') });
		const revoked = await revokeApiToken(
			locals.services.auth.apiTokenDeps,
			user.id,
			parsed.output.tokenId
		);
		if (!revoked) return fail(404, { error: say(locals, 'settings.apiTokens.notFound') });
		return { revoked: say(locals, 'settings.apiTokens.revoked') };
	}
};
