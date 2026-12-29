import { json } from '@sveltejs/kit';
import { lookUpStockCode } from '#lib/server/domain/gifts/stock-code.js';
import type { RequestHandler } from './$types';

// What the stock form asks for a typed or scanned code (docs/dev/02 §2.25.17); cookie-signed, not the scripting API.
export const GET: RequestHandler = async ({ locals, url }) => {
	const user = locals.user;
	if (!user) return json({ error: { code: 'unauthorized' } }, { status: 401 });
	const answer = await lookUpStockCode(
		locals.services.gifts.stockCodeDeps,
		{ id: user.id, householdId: user.householdId },
		{ code: url.searchParams.get('code'), private: url.searchParams.get('private') === '1' }
	);
	return json(answer, {
		status: answer.status === 'badCode' ? 400 : 200,
		headers: { 'Cache-Control': 'no-store' }
	});
};
