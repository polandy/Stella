import { json } from '@sveltejs/kit';
import { badRequest, forbidden, unauthorized } from '#lib/server/api/responses.js';
import { mayWrite } from '#lib/server/auth/api-tokens.js';
import { importViaApi } from '#lib/server/domain/import/api/api-import.js';
import { readApiImportDocument } from '#lib/server/import/api-document.js';
import type { RequestHandler } from './$types';

// As the token's member (docs/dev/02 §2.16.1); `?dryRun=true` writes nothing; 400 for a malformed body, 422 for one that cannot apply, both listing every problem with nothing written.

/** The only spellings of the switch. Anything else is refused: a typo must not mean "write". */
const DRY_RUN_VALUES: Readonly<Record<string, boolean>> = { true: true, false: false };

export const POST: RequestHandler = async ({ locals, request, url }) => {
	const user = locals.user;
	if (!user) return unauthorized();
	if (!mayWrite(locals.apiAccess)) return forbidden('readOnlyToken');

	const dryRunParam = url.searchParams.get('dryRun');
	const dryRun = dryRunParam === null ? false : DRY_RUN_VALUES[dryRunParam];
	if (dryRun === undefined) return badRequest('invalidDryRun');

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		// Not JSON is the caller's mistake, not ours; it is answered, not logged.
		return badRequest('invalidJson');
	}
	const reading = readApiImportDocument(body);
	if (!reading.ok) return json({ problems: reading.problems }, { status: 400 });

	const result = await importViaApi(
		locals.services.auth.apiImportDeps,
		// A document that names no visibility is shared, like anything added in the app (§2.10).
		{ userId: user.id, householdId: user.householdId, defaultVisibility: 'shared' },
		reading.document,
		{ dryRun, locale: locals.locale }
	);
	if (!result.ok) return json({ problems: result.problems }, { status: 422 });
	return json({
		dryRun: result.dryRun,
		added: result.added,
		changed: result.changed,
		...result.report
	});
};
