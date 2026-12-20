import { json } from '@sveltejs/kit';
import { forbidden, unauthorized } from '#lib/server/api/responses.js';
import { answerMcp } from '#lib/server/mcp/protocol.js';
import { todayFor } from '#lib/dates/today.js';
import type { RequestHandler } from './$types';

// The MCP endpoint (docs/dev/02 §2.28.10): Streamable HTTP, stateless, one JSON-RPC message per POST answered as JSON; no stream to GET, no session to DELETE.

const POST_ONLY = { status: 405, headers: { Allow: 'POST' } };

export const POST: RequestHandler = async ({ locals, request, url }) => {
	const user = locals.user;
	if (!user || !locals.apiAccess) return unauthorized();
	// A browser page on another site must not reach a server it found by DNS rebinding (MCP's transport rule).
	const origin = request.headers.get('origin');
	if (origin !== null && origin !== url.origin) return forbidden('foreignOrigin');
	const reply = await answerMcp(
		locals.services.mcp,
		{
			viewer: { id: user.id, householdId: user.householdId },
			actor: { userId: user.id, householdId: user.householdId, locale: locals.locale },
			access: locals.apiAccess,
			today: todayFor(locals.services.mcp.clock)
		},
		await request.text()
	);
	return 'body' in reply
		? json(reply.body, { status: reply.status })
		: new Response(null, { status: 202 });
};

export const GET: RequestHandler = () => new Response(null, POST_ONLY);
export const DELETE: RequestHandler = () => new Response(null, POST_ONLY);
