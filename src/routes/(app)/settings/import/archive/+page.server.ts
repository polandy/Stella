import { fail } from '@sveltejs/kit';
import { readTar, TarFormatError } from '#lib/archive/tar.js';
import { requireAdmin } from '#lib/server/auth/guards.js';
import { importArchive, splitArchive } from '#lib/server/domain/archive/import.js';
import {
	ArchiveFormatError,
	ArchiveVersionError,
	ForeignHouseholdError
} from '#lib/server/domain/archive/restore.js';
import type { Actions, PageServerLoad } from './$types';
import { say, translator } from '#lib/server/i18n/say.js';

// Restore from an archive (docs/dev/02 §2.15), admin only as it carries private records; one step, no preview: a restore never overwrites and is a no-op the second time (docs/dev/04 §4.9).

/** Read into memory whole; just under the image's 250M `BODY_SIZE_LIMIT`, so an oversized archive gets this sentence instead of a bare 413. */
const ARCHIVE_MAX_BYTES = 200 * 1024 * 1024;

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals);
	return {};
};

/** The messages a bad file earns, kept apart from the ones that mean a bug. */
function messageFor(error: unknown, locals: App.Locals): string | null {
	if (
		error instanceof TarFormatError ||
		error instanceof ArchiveFormatError ||
		error instanceof ArchiveVersionError ||
		error instanceof ForeignHouseholdError
	) {
		return error.phrase(translator(locals));
	}
	return null;
}

export const actions: Actions = {
	restore: async ({ request, locals }) => {
		const user = requireAdmin(locals);
		const form = await request.formData();
		const file = form.get('archive');

		if (!(file instanceof File) || file.size === 0) {
			return fail(400, { error: say(locals, 'archive.restore.chooseFile') });
		}
		if (file.size > ARCHIVE_MAX_BYTES) {
			return fail(400, {
				error: say(locals, 'archive.restore.tooLarge', {
					megabytes: Math.round(ARCHIVE_MAX_BYTES / (1024 * 1024))
				})
			});
		}

		try {
			const archive = splitArchive(readTar(new Uint8Array(await file.arrayBuffer())));
			const report = await importArchive(
				locals.services.archive.importArchiveDeps,
				{ userId: user.id, householdId: user.householdId },
				archive,
				locals.locale
			);
			return { report };
		} catch (error) {
			const message = messageFor(error, locals);
			// Anything else is a bug or a broken database, and must not be dressed up as advice.
			if (message === null) throw error;
			return fail(400, { error: message });
		}
	}
};
