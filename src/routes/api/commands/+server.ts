import { json } from '@sveltejs/kit';
import { readBatch, receiveQueued } from '#lib/server/commands/receive.js';
import { translator } from '#lib/server/i18n/say.js';
import type { RequestHandler } from './$types';

// The outbox's endpoint (docs/dev/04 §4.11.2, ADR-108), one answer per command in order, cookie-signed; only `application/json` is read, as that needs a CORS preflight Stella never grants, while a `text/plain` form could be posted cross-site.
export const POST: RequestHandler = async ({ locals, request }) => {
	const user = locals.user;
	if (!user) return json({ error: { code: 'unauthorized' } }, { status: 401 });

	if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
		return json({ error: { code: 'unsupportedMediaType' } }, { status: 415 });
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return json({ error: { code: 'invalidJson' } }, { status: 400 });
	}
	const batch = readBatch(body, user.id);
	if (!batch.ok) {
		// 409: the phone keeps it, until this server catches up or its own member signs in.
		return json(
			{ error: { code: batch.code } },
			{ status: batch.code === 'invalidBatch' ? 400 : 409 }
		);
	}

	const actor = { userId: user.id, householdId: user.householdId, locale: locals.locale };
	return json({
		answers: await receiveQueued(
			locals.services.offline.commandDeps,
			actor,
			translator(locals),
			batch.commands
		)
	});
};
