import { error } from '@sveltejs/kit';
import { requireUser } from '#lib/server/auth/guards.js';
import {
	archiveEntries,
	exportHousehold,
	planArchive,
	serialiseDocument
} from '#lib/server/domain/archive/archive.js';
import { tarEntry, tarTrailer } from '#lib/archive/tar.js';
import type { RequestHandler } from './$types';
import { say } from '#lib/server/i18n/say.js';

// The household archive (docs/dev/02 §2.15): POST because the export leaves a trail in the activity log and a GET could be prefetched; streamed entry by entry so photos are never all in memory.

const MIME = 'application/x-tar';

export const POST: RequestHandler = async ({ locals }) => {
	const user = requireUser(locals);
	// A full backup: it includes other members' private entries, so only the admin may take it (docs/dev/02 §2.10, §2.15); the repository scopes by household.
	if (user.role !== 'admin') throw error(403, say(locals, 'errors.export.adminOnly'));

	const { fileName, document, mediaPaths, exportedAt } = await exportHousehold(
		locals.services.archive.archiveDeps,
		{
			userId: user.id,
			householdId: user.householdId
		}
	);

	// Planned before anything is sent: a path the archive cannot carry must fail as an error, not as a truncated file that looks like a backup.
	const plan = planArchive(mediaPaths);

	const media = locals.services.media.store;
	const mtime = Math.floor(exportedAt / 1000);
	const entries = archiveEntries(plan, {
		documentText: serialiseDocument(document),
		read: (path) => media.read(path),
		onMissing: (path) =>
			console.warn(`[export] ${path} is in the database but not on disk; skipped.`)
	});

	const body = new ReadableStream<Uint8Array>({
		async start(controller) {
			try {
				for await (const { name, bytes } of entries) {
					controller.enqueue(tarEntry(name, bytes, mtime));
				}
				controller.enqueue(tarTrailer());
				controller.close();
			} catch (err) {
				controller.error(err);
			}
		}
	});

	return new Response(body, {
		headers: {
			'content-type': MIME,
			'content-disposition': `attachment; filename="${fileName}"`,
			'cache-control': 'no-store'
		}
	});
};
