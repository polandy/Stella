import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/* Health check for Docker and the PWA's reachability probe (docs/dev/07 §7.5.1). Public: anonymous callers get the status only, a signed-in member also the version and migrations. */

export const GET: RequestHandler = ({ locals }) => {
	const report = locals.services.health.check();
	const headers = { 'cache-control': 'no-store' };
	const signedIn = locals.user !== null;
	if (!report.ok) {
		return json(
			signedIn ? { status: 'unavailable', version: report.version } : { status: 'unavailable' },
			{ status: 503, headers }
		);
	}
	return json(
		signedIn
			? { status: 'ok', version: report.version, migrations: report.migrations }
			: { status: 'ok' },
		{ headers }
	);
};
